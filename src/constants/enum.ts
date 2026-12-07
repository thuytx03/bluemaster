export enum EStorageKey {
  ACCOUNTS = "ACCOUNTS",
  FACEBOOK_PROFILE = "FACEBOOK_PROFILE",
  /** Latest version the user has already been notified about */
  NOTIFY_LATEST_EXTENSION_VERSION = "NOTIFY_LATEST_EXTENSION_VERSION",
  /** Last IVersionCheckResult computed by the background */
  VERSION_CHECK = "VERSION_CHECK",
  THEME = "THEME",
  FB_SCRAPER_PROGRESS = "FB_SCRAPER_PROGRESS",
  EXTRACTED_UID_FACEBOOK = "EXTRACTED_UID_FACEBOOK",
  FB_SCRAPER_DATA = "data",
  DOWNLOAD_SINGLE_FILE_NAME_CONFIG = "DOWNLOAD_SINGLE_FILE_NAME_CONFIG",
  DOWNLOAD_SAVE_MODE = "DOWNLOAD_SAVE_MODE",
  DOWNLOAD_HISTORY = "DOWNLOAD_HISTORY",
  INBOX_PAGES_CACHE = "INBOX_PAGES_CACHE",
  /** Prefix; the page id is appended */
  INBOX_SCAN_CACHE = "INBOX_SCAN_CACHE",
  INBOX_SCAN_CONCURRENCY = "INBOX_SCAN_CONCURRENCY",
  /** The one bulk-messaging campaign the service worker is running or has scheduled */
  INBOX_CAMPAIGN = "INBOX_CAMPAIGN",
  /** Facebook groups synced per identity (profile / page), replaces the xthuy-social groups API */
  FB_SYNCED_GROUPS = "FB_SYNCED_GROUPS",
  /** Feed Focus: on/off, options and the allowed friends / groups / pages */
  FEED_FOCUS = "FEED_FOCUS",
  /** Feed Focus: posts hidden today ({ date, hidden }) */
  FEED_FOCUS_STATS = "FEED_FOCUS_STATS",
  /** Page Inviter: GraphQL invite requests learnt from Facebook's invite dialog */
  PAGE_INVITER_TEMPLATES = "PAGE_INVITER_TEMPLATES",
  /** Page Inviter: last used pages / engine / audience / safety settings */
  PAGE_INVITER_CONFIG = "PAGE_INVITER_CONFIG",
  /** Page Inviter: who was invited to which Page, and past runs */
  PAGE_INVITER_HISTORY = "PAGE_INVITER_HISTORY",
  /** Page Inviter: invites sent today per account */
  PAGE_INVITER_DAILY = "PAGE_INVITER_DAILY",
  /** Delay / safety settings of every tool, keyed by the tool's delay storage key */
  DELAY_CONFIGS = "DELAY_CONFIGS",
  /** Page Inviter: saved invitee lists (named ones + the last invited people) */
  PAGE_INVITER_SAVED_LISTS = "PAGE_INVITER_SAVED_LISTS",
  /** Message Cleaner: action / backup / protected chats / filters / safety settings */
  MESSAGE_CLEANER_CONFIG = "MESSAGE_CLEANER_CONFIG",
  /** Message Cleaner: chats archived / deleted by the tool */
  MESSAGE_CLEANER_HISTORY = "MESSAGE_CLEANER_HISTORY",
  /** Message Cleaner: chats processed today per account */
  MESSAGE_CLEANER_DAILY = "MESSAGE_CLEANER_DAILY",

  // Auto-run features
  PINNED_TOOLS = "PINNED_TOOLS",
  LAYOUT_MODE = "LAYOUT_MODE",
  UI_SCALE = "UI_SCALE",
  PANEL_POSITION = "PANEL_POSITION",
  /** Last screen of the panel (route path + query), reopened on the next load */
  LAST_ROUTE = "LAST_ROUTE",
  DIALOG_SIZE = "DIALOG_SIZE",
  AUTO_RUN_FEATURES_DISABLED = "AUTO_RUN_FEATURES_DISABLED"
}

export enum ESocialProvider {
  FACEBOOK = "FACEBOOK"
}

/** Download types for the multi-URL (single item) downloader */
export enum ESingleDownloadType {
  FACEBOOK_POST_MEDIA = "FACEBOOK_POST_MEDIA",
  FACEBOOK_VIDEO = "FACEBOOK_VIDEO",
  FACEBOOK_HIGHLIGHT_STORY = "FACEBOOK_HIGHLIGHT_STORY",
  FACEBOOK_ALBUM_MEDIA = "FACEBOOK_ALBUM_MEDIA",
  FACEBOOK_COMMENT_VIDEO = "FACEBOOK_COMMENT_VIDEO"
}

export enum ERemoteMessageType {
  GET_COOKIES = "GET_COOKIES",
  SET_COOKIE = "SET_COOKIE",
  GET_COOKIE = "GET_COOKIE",
  REMOVE_COOKIE = "REMOVE_COOKIE",
  DOWNLOAD_FILE = "DOWNLOAD_FILE",
  DOWNLOAD_FORBIDDEN_MEDIA = "DOWNLOAD_FORBIDDEN_MEDIA",
  TABS_CREATE = "TABS_CREATE",
  TABS_QUERY = "TABS_QUERY",
  TABS_REMOVE = "TABS_REMOVE",
  GET_COOKIES_LIST = "GET_COOKIES_LIST",
  BACKGROUND_FETCH = "BACKGROUND_FETCH",
  FETCH_BINARY = "FETCH_BINARY",
  SET_STORAGE = "SET_STORAGE",
  GET_STORAGE = "GET_STORAGE",
  REMOVE_STORAGE = "REMOVE_STORAGE",
  VERSION_CHECK = "VERSION_CHECK"
}
