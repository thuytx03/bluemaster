import { useTranslation } from "react-i18next"

import { usePagedCachedList } from "src/modules/account/hooks/usePagedCachedList"
import groupsService from "src/modules/account/services/groups.service"
import type { PendingGroup } from "src/modules/account/types/groups.types"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { CACHE_TIME } from "src/modules/facebook/services/fb-graphql.service"

export const usePendingGroups = () => {
  const { profile } = useFacebook()
  const { t } = useTranslation()
  const list = usePagedCachedList<PendingGroup>({
    getUid: () => (profile?.fb_dtsg ? profile.uid : null),
    cacheKey: (uid) => `fb_pending_groups_${uid}`,
    ttl: CACHE_TIME.ONE_HOUR,
    notLoggedInMessage: t("groups_panel_not_logged_in_or_loading"),
    fetchAll: ({ cursor, initial, onPage }) =>
      groupsService.fetchPendingGroups({ cursor, initial, onPage })
  })

  const cancelRequest = async (id: string): Promise<boolean> => {
    const myUid = profile?.uid
    if (!myUid) return false
    const success = await groupsService.leaveGroup(id, myUid)
    if (success) list.removeItem(id)
    return success
  }

  return {
    state: list.state,
    error: list.error,
    pendingGroups: list.items,
    hasNextPage: list.hasNextPage,
    endCursor: list.endCursor,
    load: list.load,
    cancelRequest
  }
}
