import $ from "jquery"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ExportState, FormatType, Member } from "src/modules/facebook/types/facebook.types"
import { chromeUtils } from "src/utils/chrome.util"
import facebookService from "src/modules/facebook/services/facebook.service"
import { getFbDtsg, parseSafe } from "src/modules/facebook/services/fb-graphql.service"
import { showErrorToast } from "src/utils/toast.util"
import { EStorageKey } from "src/constants/enum"

export const onStartExtension = async (data: any) => {
  await chromeUtils.setStorage(EStorageKey.FB_SCRAPER_DATA, {
    ...data,
    active: true
  })
}

const removeCacheStorage = async () => {
  await chromeUtils.removeStorage(EStorageKey.FB_SCRAPER_DATA)
}

export const useFacebookUIDScraper = () => {
  const { t } = useTranslation()
  const fileName = "danh_sach_uid_txt_" + new Date().getTime()

  const configRef = useRef({
    indexOption: 0,
    isNextPage: true,
    type: "",
    cursorEnd: null as string | null,
    timeoutId: null as NodeJS.Timeout | null,
    fb_dtsg: null as string | null,
    status: "continue",
    options: [] as any[],
    postId: ""
  })

  const [state, setState] = useState<ExportState>({
    count: 0,
    options: [],
    arrUID: [],
    status: "continue",
    success: false
  })

  const textAreaRef = useRef<HTMLTextAreaElement>(null)
  const isRestoring = useRef(false)
  const isScrapingActive = useRef(false)
  const targetUrlRef = useRef<string>("")
  const [isCopy, setIsCopy] = useState<boolean>(false)
  const [format, setFormat] = useState<FormatType>('uid_name')
  const formatRef = useRef<FormatType>('uid_name')

  const formatLine = (m: Member, fmt: FormatType): string => {
    if (fmt === 'uid') return m.uid
    return m.name ? `${m.uid}|${m.name}` : m.uid
  }

  const handleFormatChange = (newFormat: FormatType) => {
    setFormat(newFormat)
    formatRef.current = newFormat
    if (textAreaRef.current) {
      const lines = state.arrUID.map(m => formatLine(m, newFormat))
      textAreaRef.current.value = lines.join('\n') + (lines.length ? '\n' : '')
    }
  }

  const updateState = (updates: Partial<ExportState>) => {
    setState((prev) => ({ ...prev, ...updates }))
  }

  /** The live fb_dtsg (verified account), else the one fetched for this run; never persisted. */
  const currentDtsg = (): string | null =>
    getFbDtsg() || configRef.current.fb_dtsg

  /** A page could not be read: stop (resumable with Continue) and say so. */
  const failScrape = (error?: unknown) => {
    if (error) console.error("UID scraper:", error)
    configRef.current.status = "stop"
    stopSearchUid()
    updateState({ status: "stop" })
    showErrorToast(t("facebook_uid_scraper_parse_error"))
  }

  const getIdUrl = (url: string): string => {
    const parts = url.split("/")
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i]) return parts[i]
    }
    return ""
  }

  const getCookie = (name: string): string => {
    const nameEq = name + "="
    const cookies = document.cookie.split(";")
    for (let cookie of cookies) {
      cookie = cookie.trim()
      if (cookie.indexOf(nameEq) === 0) {
        return cookie.substring(nameEq.length)
      }
    }
    return ""
  }

  const userID = getCookie("c_user")

  const handleStop = () => {
    updateState({ status: "stop" })
    configRef.current.status = "stop"
    if (configRef.current.timeoutId) {
      clearTimeout(configRef.current.timeoutId)
    }
  }

  const handleContinue = () => {
    updateState({ status: "continue" })
    configRef.current.status = "continue"
    if (!configRef.current.isNextPage && !configRef.current.options[configRef.current.indexOption]) {
      finishSearchUid()
      return
    }
    index(configRef.current.type, configRef.current.cursorEnd)
  }

  const cleanup = () => {
    isScrapingActive.current = false
    configRef.current.status = "stop"
    removeCacheStorage()
    chromeUtils.removeStorage(EStorageKey.FB_SCRAPER_PROGRESS)
    stopSearchUid()
  }

  const finishSearchUid = () => {
    updateState({ status: "stop", success: true })
    stopSearchUid()
  }

  const stopSearchUid = () => {
    if (configRef.current.timeoutId !== null) {
      clearTimeout(configRef.current.timeoutId)
      configRef.current.timeoutId = null
    }
  }

  const getQuantityMember = (): number => {
    if (textAreaRef.current) {
      return textAreaRef.current.value.split("\n").filter((line) => line !== "")
        .length
    }
    return 0
  }

  const setListMemberUid = async (member: {
    id: string
    name?: string
    url?: string
  }) => {
    let isValid = true
    const isExisting = state.arrUID.some((item) => item.uid === member.id)

    if (member.name && !isExisting) {
      if (
        member.id.length > 16 ||
        [
          "Người dùng Facebook",
          "Facebook User",
          "Facebook user",
          "facebook user"
        ].includes(member.name)
      ) {
        isValid = false
      }
      if (isValid) {
        const newMember: Member = { uid: member.id, name: member.name, url: member.url }
        setState((prevState) => ({ ...prevState, arrUID: [newMember, ...prevState.arrUID] }))
        if (textAreaRef.current) {
          textAreaRef.current.value = formatLine(newMember, formatRef.current) + "\n" + textAreaRef.current.value
        }
      }
    }

    if (member.id && !member.name) {
      const newMember: Member = { uid: member.id }
      setState((prevState) => ({ ...prevState, arrUID: [newMember, ...prevState.arrUID] }))
      if (textAreaRef.current) {
        textAreaRef.current.value = formatLine(newMember, formatRef.current) + "\n" + textAreaRef.current.value
      }
    }
  }

  const getUIdMembersGroup = async (
    apiUrl: string,
    userId: string,
    groupId: string,
    cursor: string | null = null
  ) => {
    const requestData = {
      av: userId,
      __user: userId,
      __a: 1,
      __dyn:
        "7AzHK4HwkEng5K8G6EjBAg2owIxu13wFwnUW3q2ibwNw9G2Saw8i2S1DwUx60GE3Qwb-q7oc81xoswMwto886C11wBz83WwtohwGxu782lwv89kbxS2218wc61awko5m1mzXw8W58jwGzEaE5e7oqBwJK2W5olwuEjUlDw-wUwxwjFovUaU3VBwFKq2-azo6O14wwwOg2cwMwhEkxebwHwNxe6Uak0zU8oC1Hg6C13whEeE4WVU-4Edouw",
      __csr:
        "l3A9gDkYIkxIlkl69W5lqJ8myhD4EiDbnSDaBlWiL9QGEjFbhti9j9kQCGjKrDT-jtd94y92ly4hGqEF2pq-h6Qp7WhGDy-dizpqRF2pFotAyU-fV4uppHUiLBG5obEWbDxbFwoqx2cBxaay8gxm3h38jzU5m3-2S8x6bwxwp8-i3i1zwFxG3e3S58bE98eU5i1Ewfmdwzw6KweC0a1w1Gq0d6w05mxw8S08ow3pE0GS0sC02tC5o0J-1MwdW0vC0dXCw13vyFGg0205w3K8y13BDgG05V8",
      __hsi: 0x660fcec73e49b800,
      __comet_req: 15,
      fb_dtsg: currentDtsg(),
      jazoest: 0x6417,
      lsd: "gev7cofpOqIHSoBfdhSxNR",
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name:
        "GroupsCometMembersPageNewMembersSectionRefetchQuery",
      variables: JSON.stringify({
        count: 10,
        cursor: cursor,
        groupID: groupId,
        scale: 1.5,
        id: groupId
      }),
      doc_id: 0x199d031e73c95f
    }

    if (configRef.current.timeoutId) {
      clearTimeout(configRef.current.timeoutId)
      configRef.current.timeoutId = null
    }

    if (configRef.current.status === "continue") {
      configRef.current.timeoutId = setTimeout(async () => {
        $.ajax({
          type: "POST",
          url: apiUrl,
          data: requestData
        })
          .done(async (response: any) => {
            try {
              const data = parseSafe(response, null)
              if (!data || typeof data !== "object") {
                failScrape()
                return
              }
              if (!data?.data?.node) {
                getUIdMembersGroup(
                  apiUrl,
                  userId,
                  groupId,
                  configRef.current.cursorEnd
                )
                return
              }
              const members = data.data.node.new_members.edges
              configRef.current.isNextPage =
                data.data.node.new_members.page_info.has_next_page
              configRef.current.cursorEnd =
                data.data.node.new_members.page_info.end_cursor
              members.forEach((member: any) => {

                setListMemberUid({
                  id: member.node.id,
                  name: member.node.name,
                  url: member.node.url
                })
              })

              updateState({ count: getQuantityMember() })

              if (configRef.current.isNextPage) {
                await getUIdMembersGroup(
                  apiUrl,
                  userId,
                  groupId,
                  configRef.current.cursorEnd
                )
              } else {
                finishSearchUid()
              }
            } catch (e) {
              failScrape(e)
            }
          })
          .fail(() => {
            failScrape()
          })
      }, 1500)
      return
    }
    stopSearchUid()
  }

  const getUidInPost = async (
    apiUrl: string,
    postId: string,
    option: any,
    cursor: any = null
  ) => {
    switch (option) {
      case "comment":
        if (cursor) {
          await getUidCommentInPost(apiUrl, postId, cursor)
        } else {
          await getUidCommentInPost(apiUrl, postId)
        }
        break
      case "like":
        if (cursor) {
          await getUidReactorsInPost(apiUrl, postId, cursor)
        } else {
          await getUidReactorsInPost(apiUrl, postId)
        }
        break
      case "share":
        if (cursor) {
          await getUidShareInPost(apiUrl, postId, cursor)
        } else {
          await getUidShareInPost(apiUrl, postId)
        }
        break
      default:
        finishSearchUid()
    }
  }

  const getUidCommentInPost = async (
    apiUrl: string,
    postId: string,
    cursor: any = null
  ) => {
    const requestData = {
      av: userID,
      __user: userID,
      __a: 1,
      __dyn: "",
      __req: "1c",
      __be: 1,
      __pc: "PHASED: ufi_home_page_pkg",
      dpr: 1,
      __comet_req: false,
      fb_dtsg: currentDtsg(),
      jazoest: 0x63cf,
      __ccg: "GOOD",
      __rev: 0x3c8e5ef1,
      __spin_r: 0x3c8e5ef1,
      __spin_b: "trunk",
      __spin_t: Date.now(),
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name: "CometUFICommentsProviderPaginationQuery",
      variables: cursor
        ? JSON.stringify({
            after: cursor,
            before: null,
            displayCommentsFeedbackContext: null,
            displayCommentsContextEnableComment: null,
            displayCommentsContextIsAdPreview: null,
            displayCommentsContextIsAggregatedShare: null,
            displayCommentsContextIsStorySet: null,
            feedLocation: "NEWSFEED",
            feedbackID: btoa("feedback:" + postId),
            feedbackSource: 1,
            first: 10,
            focusCommentID: null,
            includeHighlightedComments: false,
            includeNestedComments: true,
            initialViewOption: "RANKED_THREADED",
            isInitialFetch: false,
            isPaginating: true,
            last: null,
            scale: 1,
            topLevelViewOption: null,
            useDefaultActor: false,
            viewOption: null,
            UFI2CommentsProvider_commentsKey: "CometModernHomeFeedQuery"
          })
        : JSON.stringify({
            after: null,
            before: null,
            displayCommentsFeedbackContext: null,
            displayCommentsContextEnableComment: null,
            displayCommentsContextIsAdPreview: null,
            displayCommentsContextIsAggregatedShare: null,
            displayCommentsContextIsStorySet: null,
            feedLocation: "NEWSFEED",
            feedbackID: btoa("feedback:" + postId),
            feedbackSource: 1,
            first: 10,
            focusCommentID: null,
            includeHighlightedComments: false,
            includeNestedComments: true,
            initialViewOption: "RANKED_THREADED",
            isInitialFetch: false,
            isPaginating: true,
            last: null,
            scale: 1,
            topLevelViewOption: null,
            useDefaultActor: false,
            viewOption: null,
            UFI2CommentsProvider_commentsKey: "CometModernHomeFeedQuery"
          }),
      server_timestamps: true,
      doc_id: 0x142a50c63c43a1
    }

    if (configRef.current.timeoutId) {
      clearTimeout(configRef.current.timeoutId)
      configRef.current.timeoutId = null
    }

    if (configRef.current.status === "continue") {
      configRef.current.timeoutId = setTimeout(() => {
        $.ajax({
          type: "POST",
          url: apiUrl,
          data: requestData,
          success: async function (response: any) {
            try {
              const data = parseSafe(response, null)
              const comments = data.data.feedback.display_comments.edges
              configRef.current.cursorEnd =
                data.data.feedback.display_comments.page_info.end_cursor
              configRef.current.isNextPage =
                data.data.feedback.display_comments.page_info.has_next_page

              if (!comments || !comments.length) {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
                return
              }

              comments.forEach((comment: any) => {
                setListMemberUid({
                  id: comment.node.author.id,
                  name: comment.node.author.name
                })
              })

              updateState({ count: getQuantityMember() })

              if (configRef.current.isNextPage) {
                await getUidCommentInPost(
                  apiUrl,
                  postId,
                  configRef.current.cursorEnd
                )
              } else {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
              }
            } catch (e) {
              failScrape(e)
            }
          },
          error: function () {
            failScrape()
          }
        })
      }, 1500)
      return
    }
    stopSearchUid()
  }

  const getUidShareInPost = async (
    apiUrl: string,
    postId: string,
    cursor: any = null
  ) => {
    const requestData = {
      av: userID,
      __user: userID,
      __a: 1,
      __dyn: "",
      __req: "1c",
      __be: 1,
      __pc: "PHASED: ufi_home_page_pkg",
      dpr: 1,
      __comet_req: false,
      fb_dtsg: currentDtsg(),
      jazoest: 0x63cf,
      __ccg: "GOOD",
      __rev: 0x3c8e5ef1,
      __spin_r: 0x3c8e5ef1,
      __spin_b: "trunk",
      __spin_t: Date.now(),
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name: "CometResharesFeedPaginationQuery",
      variables: cursor
        ? JSON.stringify({
            UFI2CommentsProvider_commentsKey: "CometResharesDialogQuery",
            count: 1,
            cursor: cursor,
            displayCommentsContextEnableComment: null,
            displayCommentsContextIsAdPreview: null,
            displayCommentsContextIsAggregatedShare: null,
            displayCommentsContextIsStorySet: null,
            displayCommentsFeedbackContext: null,
            feedLocation: "SHARE_OVERLAY",
            feedbackSource: 1,
            focusCommentID: null,
            privacySelectorRenderLocation: "COMET_STREAM",
            renderLocation: "reshares_dialog",
            scale: 1,
            useDefaultActor: false,
            id: btoa("feedback:" + postId)
          })
        : JSON.stringify({
            UFI2CommentsProvider_commentsKey: "CometResharesDialogQuery",
            count: 1,
            cursor: null,
            displayCommentsContextEnableComment: null,
            displayCommentsContextIsAdPreview: null,
            displayCommentsContextIsAggregatedShare: null,
            displayCommentsContextIsStorySet: null,
            displayCommentsFeedbackContext: null,
            feedLocation: "SHARE_OVERLAY",
            feedbackSource: 1,
            focusCommentID: null,
            privacySelectorRenderLocation: "COMET_STREAM",
            renderLocation: "reshares_dialog",
            scale: 1,
            useDefaultActor: false,
            id: btoa("feedback:" + postId)
          }),
      server_timestamps: true,
      doc_id: 0xfd9b51ddbe49f
    }

    if (configRef.current.timeoutId) {
      clearTimeout(configRef.current.timeoutId)
      configRef.current.timeoutId = null
    }

    if (configRef.current.status === "continue") {
      configRef.current.timeoutId = setTimeout(() => {
        $.ajax({
          type: "POST",
          url: apiUrl,
          data: requestData,
          success: async function (response: any) {
            try {
              const data = parseSafe(response, null)
              const shares = data.data.node.reshares.edges
              configRef.current.cursorEnd =
                data.data.node.reshares.page_info.end_cursor
              configRef.current.isNextPage =
                data.data.node.reshares.page_info.has_next_page

              if (!shares || !shares.length) {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
                return
              }

              shares.forEach((share: any) => {
                const actor = share.node.comet_sections.context_layout.story.comet_sections.title.story.actors[0]
                setListMemberUid({ id: actor.id, name: actor.name })
              })
              updateState({ count: getQuantityMember() })

              if (configRef.current.isNextPage) {
                await getUidShareInPost(
                  apiUrl,
                  postId,
                  configRef.current.cursorEnd
                )
              } else {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
              }
            } catch (e) {
              failScrape(e)
            }
          },
          error: function () {
            failScrape()
          }
        })
      }, 1500)
      return
    }
    stopSearchUid()
  }

  const getUidReactorsInPost = async (
    apiUrl: string,
    postId: string,
    cursor: any = null
  ) => {
    const requestData = {
      av: userID,
      __user: userID,
      __a: 1,
      __dyn: "",
      __req: "1c",
      __be: 1,
      __pc: "PHASED: ufi_home_page_pkg",
      dpr: 1,
      __comet_req: false,
      fb_dtsg: currentDtsg(),
      jazoest: 0x63cf,
      __ccg: "GOOD",
      __rev: 0x3c8e5ef1,
      __spin_r: 0x3c8e5ef1,
      __spin_b: "trunk",
      __spin_t: Date.now(),
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name: "CometUFIReactionsDialogTabContentRefetchQuery",
      variables: cursor
        ? JSON.stringify({
            count: 10,
            cursor: cursor,
            feedbackTargetID: btoa("feedback:" + postId),
            reactionType: "NONE",
            scale: 1,
            id: btoa("feedback:" + postId)
          })
        : JSON.stringify({
            count: 10,
            cursor: null,
            feedbackTargetID: btoa("feedback:" + postId),
            reactionType: "NONE",
            scale: 1,
            id: btoa("feedback:" + postId)
          }),
      server_timestamps: true,
      doc_id: 0xe2cfe796cc080
    }

    if (configRef.current.timeoutId) {
      clearTimeout(configRef.current.timeoutId)
      configRef.current.timeoutId = null
    }

    if (configRef.current.status === "continue") {
      configRef.current.timeoutId = setTimeout(() => {
        $.ajax({
          type: "POST",
          url: apiUrl,
          data: requestData,
          success: async function (response: any) {
            try {
              const data = parseSafe(response, null)
              const reactors = data.data.node.reactors.edges
              configRef.current.cursorEnd =
                data.data.node.reactors.page_info.end_cursor
              configRef.current.isNextPage =
                data.data.node.reactors.page_info.has_next_page

              if (!reactors || !reactors.length) {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
                return
              }

              reactors.forEach((reactor: any) => {
                setListMemberUid({ id: reactor.node.id, name: reactor.node.name })
              })
              updateState({ count: getQuantityMember() })

              if (configRef.current.isNextPage) {
                await getUidReactorsInPost(
                  apiUrl,
                  postId,
                  configRef.current.cursorEnd
                )
              } else {
                configRef.current.indexOption += 1
                getUidInPost(apiUrl, postId, configRef.current.options[configRef.current.indexOption])
              }
            } catch (e) {
              failScrape(e)
            }
          },
          error: function () {
            failScrape()
          }
        })
      }, 1500)
      return
    }
    stopSearchUid()
  }

  const fetchUidPost = async (url: string, apiUrl: string) => {
    try {
      // Works for /posts/<id>, permalink, story.php?story_fbid= and pfbid links
      configRef.current.postId = await facebookService.getPostIdFromUrl(url)
      getUidInPost(
        apiUrl,
        configRef.current.postId,
        configRef.current.options[configRef.current.indexOption],
        configRef.current.cursorEnd
      )
    } catch (e) {
      showErrorToast((e as Error).message || "Không lấy được ID bài viết")
      stopSearchUid()
    }
  }

  const index = async (
    actionType: string,
    additionalParam: string | null = null
  ) => {
    if (!currentDtsg()) {
      chrome.runtime.sendMessage(
        { action: "FB_DTSG", c_user: userID },
        (response) => {
          if (response) {
            // kept in memory only: a token must not be written to facebook.com storage
            configRef.current.fb_dtsg = response
            checkType(actionType, additionalParam)
          } else {
            console.log("Không thể lấy được token")
          }
        }
      )
      return
    }
    checkType(actionType, additionalParam)
  }

  const checkType = async (
    type: string,
    additionalParam: string | null = null
  ) => {
    switch (type) {
      case "group": {
        const groupID = getIdUrl(targetUrlRef.current)
        if (additionalParam && userID) {
          await getUIdMembersGroup(
            "https://www.facebook.com/api/graphql",
            userID,
            groupID,
            additionalParam
          )
        } else {
          await getUIdMembersGroup(
            "https://www.facebook.com/api/graphql",
            userID || "0",
            groupID
          )
        }
        break
      }
      case "post":
        if (additionalParam) {
          await getUidInPost(
            "https://www.facebook.com/api/graphql",
            configRef.current.postId,
            configRef.current.options[configRef.current.indexOption],
            additionalParam
          )
        } else {
          await fetchUidPost(
            targetUrlRef.current,
            "https://www.facebook.com/api/graphql"
          )
        }
        break
    }
  }

  useEffect(() => {
    if (isScrapingActive.current && !isRestoring.current) {
      chromeUtils.setStorage(EStorageKey.FB_SCRAPER_PROGRESS, {
        state,
        config: {
          indexOption: configRef.current.indexOption,
          isNextPage: configRef.current.isNextPage,
          type: configRef.current.type,
          cursorEnd: configRef.current.cursorEnd,
          options: configRef.current.options,
          postId: configRef.current.postId
        },
        textAreaValue: textAreaRef.current?.value || "",
        url: targetUrlRef.current
      }, { expireInDays: 7 })
    }
  }, [state])

  useEffect(() => {
    let ignore = false
    ;(async () => {
      const scraperData = await chromeUtils.getStorage<any>(EStorageKey.FB_SCRAPER_DATA)
      if (ignore) return
      const progress = await chromeUtils.getStorage<any>(EStorageKey.FB_SCRAPER_PROGRESS)

      if (scraperData && scraperData.active) {
        chromeUtils.removeStorage(EStorageKey.FB_SCRAPER_PROGRESS)
        isScrapingActive.current = true
        targetUrlRef.current = scraperData.url || ""
        updateState({ status: "continue", success: false, arrUID: [], count: 0 })
        if (textAreaRef.current) textAreaRef.current.value = ""
        configRef.current.options = scraperData.options || []
        configRef.current.indexOption = 0
        configRef.current.type = scraperData.type
        removeCacheStorage()
        index(scraperData.type)
      } else if (progress && progress.url) {
        targetUrlRef.current = progress.url
        isRestoring.current = true
        updateState({ ...progress.state, status: "stop" })
        // older saves carried fb_dtsg: never restore it, the live token is read per request
        const { fb_dtsg: _staleDtsg, ...savedConfig } = progress.config ?? {}
        configRef.current = {
          ...configRef.current,
          ...savedConfig,
          fb_dtsg: null,
          status: "stop"
        }
        const textToRestore = progress.textAreaValue || progress.state?.arrUID?.map((u: any) => u.name ? `${u.uid}|${u.name}` : u.uid).join('\n') + '\n'
        const trySetText = () => {
          if (textAreaRef.current) {
            textAreaRef.current.value = textToRestore
            setTimeout(() => { isRestoring.current = false }, 100)
          } else {
            requestAnimationFrame(trySetText)
          }
        }
        requestAnimationFrame(trySetText)
      }
    })()
    return () => { ignore = true }
    // Restore an in-progress scrape once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Stop the timeout chain on unmount (an in-flight request then schedules nothing)
  useEffect(() => {
    // drop the token older versions wrote to facebook.com's localStorage
    window.localStorage.removeItem("fb_dtsg")
    const config = configRef
    return () => {
      config.current.status = "stop"
      if (config.current.timeoutId) clearTimeout(config.current.timeoutId)
      config.current.timeoutId = null
    }
  }, [])

  return {
    state,
    textAreaRef,
    isCopy,
    setIsCopy,
    cleanup,
    handleStop,
    handleContinue,
    fileName,
    format,
    handleFormatChange
  }
}
