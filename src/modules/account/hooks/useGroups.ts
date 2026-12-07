import { useTranslation } from "react-i18next"

import { usePagedCachedList } from "src/modules/account/hooks/usePagedCachedList"
import groupsService from "src/modules/account/services/groups.service"
import type { JoinedGroup } from "src/modules/account/types/groups.types"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { CACHE_TIME } from "src/modules/facebook/services/fb-graphql.service"

export const useGroups = () => {
  const { profile } = useFacebook()
  const { t } = useTranslation()
  const list = usePagedCachedList<JoinedGroup>({
    getUid: () => (profile?.fb_dtsg ? profile.uid : null),
    cacheKey: (uid) => `fb_joined_groups_${uid}`,
    ttl: CACHE_TIME.ONE_DAY,
    notLoggedInMessage: t("groups_panel_not_logged_in_or_loading"),
    fetchAll: ({ cursor, initial, onPage }) =>
      groupsService.fetchJoinedGroups({ cursor, initial, onPage })
  })

  const leaveGroup = async (id: string): Promise<boolean> => {
    const myUid = profile?.uid
    if (!myUid) return false
    const success = await groupsService.leaveGroup(id, myUid)
    if (success) list.removeItem(id)
    return success
  }

  return {
    state: list.state,
    error: list.error,
    groups: list.items,
    hasNextPage: list.hasNextPage,
    endCursor: list.endCursor,
    load: list.load,
    leaveGroup
  }
}
