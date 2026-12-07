import { useCallback, useState } from 'react';

import { CACHE_TIME, getMyUid } from 'src/modules/facebook/services/fb-graphql.service';
import { useTranslation } from 'react-i18next';
import friendsService from 'src/modules/account/services/friends.service';
import { ListPage, usePagedCachedList } from 'src/modules/account/hooks/usePagedCachedList';
import type { BlockedUser, BlockeesPage, Friend, RestrictedUser } from 'src/modules/account/types/friends.types';
import {
    getFromLocalStorageWithExpiry,
    removeFromLocalStorage,
    saveToLocalStorageWithExpiry,
} from 'src/utils/storage.util';

export const useFriends = () => {
    const { t } = useTranslation();
    const [state, setState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [error, setError] = useState<string | null>(null);
    const [friends, setFriends] = useState<Friend[]>([]);
    const [totalCount, setTotalCount] = useState<number>(0);
    const [hasNextPage, setHasNextPage] = useState(false);
    const [endCursor, setEndCursor] = useState<string | null>(null);

    const blockeeListConfig = (
        key: string,
        fetchPage: (uid: string, cursor: string | null) => Promise<BlockeesPage<BlockedUser> | null>,
    ) => ({
        getUid: getMyUid,
        cacheKey: (uid: string) => `${key}_${uid}`,
        ttl: CACHE_TIME.ONE_DAY,
        notLoggedInMessage: t('friends_error_not_logged_in'),
        fallbackErrorMessage: t('friends_error_generic'),
        // One page per load; the list is cached only once the last page is reached.
        fetchAll: async ({
            uid,
            cursor,
            initial,
            onPage,
        }: {
            uid: string;
            cursor: string | null;
            initial: BlockedUser[];
            onPage: (page: ListPage<BlockedUser>) => void;
        }) => {
            const page = await fetchPage(uid, cursor);
            if (!page) return { items: initial, completed: false };
            const items = [...initial, ...page.users];
            onPage({ items, hasNextPage: page.hasNextPage, endCursor: page.endCursor });
            return { items, completed: !page.hasNextPage };
        },
    });

    const blocked = usePagedCachedList<BlockedUser>(
        blockeeListConfig('fb_blocked_users', friendsService.fetchBlockedUsersPage),
    );
    const restricted = usePagedCachedList<RestrictedUser>(
        blockeeListConfig('fb_restricted_users', friendsService.fetchRestrictedUsersPage),
    );
    const messageBlocked = usePagedCachedList<BlockedUser>(
        blockeeListConfig('fb_message_blocked_users', friendsService.fetchMessageBlockedUsersPage),
    );
    const setBlockedUsers = blocked.setItems;
    const setRestrictedUsers = restricted.setItems;
    const setMessageBlockedUsers = messageBlocked.setItems;

    const load = useCallback(
        async ({
            cursor = null,
            accumulate = false,
            forceRefresh = false,
        }: {
            cursor: string | null;
            accumulate?: boolean;
            forceRefresh?: boolean;
        }): Promise<void> => {
            setState('loading');
            setError(null);
            if (!accumulate && cursor === null) {
                setFriends([]);
            }

            try {
                const uid = getMyUid();
                if (!uid) {
                    throw new Error(t('friends_error_not_logged_in'));
                }

                const cacheKey = `fb_friends_${uid}`;
                if (!forceRefresh && !accumulate && cursor === null) {
                    const cachedData = getFromLocalStorageWithExpiry<{ count: number; list: Friend[] }>(cacheKey);
                    if (cachedData !== null) {
                        setFriends(cachedData.list);
                        setTotalCount(cachedData.count);
                        setState('success');
                        return;
                    }
                }

                // Get total friends count
                const count = await friendsService.fetchFriendsCount(uid);
                setTotalCount(count);

                const result = await friendsService.fetchAllFriends(
                    uid,
                    cursor,
                    accumulate ? friends : [],
                    (list, nextCursor) => {
                        setFriends(list);
                        setHasNextPage(nextCursor !== null);
                        setEndCursor(nextCursor);
                    },
                );
                if (result.complete) {
                    saveToLocalStorageWithExpiry(cacheKey, { count, list: result.list }, CACHE_TIME.ONE_DAY);
                }
                setState('success');
            } catch (err) {
                setState('error');
                setError(err instanceof Error ? err.message : t('friends_error_generic'));
            }
        },
        [friends, t],
    );

    const unfriend = async (id: string): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.unfriendUser(uid, id);

        if (success) {
            const cacheKey = `fb_friends_${uid}`;
            const cached = getFromLocalStorageWithExpiry<{ count: number; list: Friend[] }>(cacheKey);
            if (cached) {
                saveToLocalStorageWithExpiry(
                    cacheKey,
                    { count: Math.max(0, cached.count - 1), list: cached.list.filter((f) => f.id !== id) },
                    CACHE_TIME.ONE_DAY,
                );
            }
        }
        return success;
    };

    const block = async (id: string): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.blockUser(uid, id);

        if (success) {
            const cacheKey = `fb_friends_${uid}`;
            const cached = getFromLocalStorageWithExpiry<{ count: number; list: Friend[] }>(cacheKey);
            if (cached) {
                saveToLocalStorageWithExpiry(
                    cacheKey,
                    { count: Math.max(0, cached.count - 1), list: cached.list.filter((f) => f.id !== id) },
                    CACHE_TIME.ONE_DAY,
                );
            }
            removeFromLocalStorage(`fb_blocked_users_${uid}`);
        }
        return success;
    };

    const unblock = async (id: string): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.unblockUser(uid, id);

        if (success) {
            setBlockedUsers((prev) => prev.filter((u) => u.id !== id));
            removeFromLocalStorage(`fb_blocked_users_${uid}`);
        }

        return success;
    };

    const restrict = async (id: string, action: 'BLOCK' | 'UNBLOCK'): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.setRestricted(uid, id, action);

        if (success) {
            if (action === 'BLOCK') {
                const friend = friends.find((f) => f.id === id);
                if (friend) {
                    const newRestrictedUser: RestrictedUser = {
                        id: friend.id,
                        name: friend.name,
                        gender: friend.gender,
                        profilePic: friend.profilePic,
                    };
                    setRestrictedUsers((prev) => {
                        if (prev.some((u) => u.id === id)) return prev;
                        return [...prev, newRestrictedUser];
                    });
                }
            } else {
                setRestrictedUsers((prev) => prev.filter((u) => u.id !== id));
            }
            removeFromLocalStorage(`fb_restricted_users_${uid}`);
        }

        return success;
    };

    const blockMessage = async (id: string, action: 'BLOCK' | 'UNBLOCK'): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.setMessageBlock(uid, id, action);

        if (success) {
            if (action === 'BLOCK') {
                const friend = friends.find((f) => f.id === id);
                if (friend) {
                    const newBlockedUser: BlockedUser = {
                        id: friend.id,
                        name: friend.name,
                        gender: friend.gender,
                        profilePic: friend.profilePic,
                    };
                    setMessageBlockedUsers((prev) => {
                        if (prev.some((u) => u.id === id)) return prev;
                        return [...prev, newBlockedUser];
                    });
                }
            } else {
                setMessageBlockedUsers((prev) => prev.filter((u) => u.id !== id));
            }
            removeFromLocalStorage(`fb_message_blocked_users_${uid}`);
        }

        return success;
    };

    const poke = async (id: string): Promise<boolean> => {
        const uid = getMyUid();
        if (!uid) return false;

        const success = await friendsService.pokeUser(uid, id);
        return success;
    };

    return {
        state,
        error,
        friends,
        totalCount,
        hasNextPage,
        endCursor,
        load,
        unfriend,
        block,
        unblock,
        blockedUsers: blocked.items,
        blockedState: blocked.state,
        blockedHasNextPage: blocked.hasNextPage,
        blockedEndCursor: blocked.endCursor,
        loadBlockedUsers: blocked.load,
        restrictedUsers: restricted.items,
        restrictedState: restricted.state,
        restrictedHasNextPage: restricted.hasNextPage,
        restrictedEndCursor: restricted.endCursor,
        loadRestrictedUsers: restricted.load,
        restrict,
        messageBlockedUsers: messageBlocked.items,
        messageBlockedState: messageBlocked.state,
        messageBlockedHasNextPage: messageBlocked.hasNextPage,
        messageBlockedEndCursor: messageBlocked.endCursor,
        loadMessageBlockedUsers: messageBlocked.load,
        blockMessage,
        poke,
    };
};
