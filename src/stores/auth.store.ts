import axios from "axios"
import { create } from "zustand"

import { ESocialProvider, EStorageKey } from "src/constants/enum"
import facebookService from "src/modules/facebook/services/facebook.service"
import { IAccounts } from "src/modules/facebook/types/account.types"
import { chromeUtils } from "src/utils/chrome.util"

export interface IAuth {
  isAuthenticated: boolean
}

interface IAuthStore {
  accounts: IAccounts
  authenticate: (socialProvider: ESocialProvider) => Promise<void>
  logout: (socialProvider: ESocialProvider) => Promise<void>
  updateAccountData: (accountData: any) => void
}

/**
 * Local blob URL for an avatar, or the original URL if it cannot be fetched.
 * Facebook CDN links are signed and expire after a few days, so a failed
 * download must never fail authentication or loading the saved account.
 */
export async function loadAvatar(url?: string): Promise<string> {
  if (!url) return ""
  try {
    const { data } = await axios.get(url, { responseType: "blob" })
    return URL.createObjectURL(data)
  } catch {
    return url
  }
}

const useAuthStore = create<IAuthStore>((setState, getState) => ({
  accounts: {
    [ESocialProvider.FACEBOOK]: null
  },

  authenticate: async <T extends ESocialProvider>(socialProvider: T) => {
    const authenticateFunction = {
      [ESocialProvider.FACEBOOK]: facebookService.getFacebookAccountData
    }
    const accountData = await authenticateFunction[socialProvider]()
    const accountsInStorage = await chromeUtils.getStorage<IAccounts>(
      EStorageKey.ACCOUNTS
    )
    await chromeUtils.setStorage(EStorageKey.ACCOUNTS, {
      ...accountsInStorage,
      [socialProvider]: accountData
    })

    const avatarUrl = await loadAvatar(accountData?.avatar)
    const previous = getState().accounts[socialProvider]?.avatar
    if (previous?.startsWith("blob:")) URL.revokeObjectURL(previous)
    setState((state) => ({
      accounts: {
        ...state.accounts,
        [socialProvider]: { ...accountData, avatar: avatarUrl }
      }
    }))
  },

  updateAccountData: (newAccounts: IAccounts) => {
    setState((state) => ({
      accounts: { ...state.accounts, ...newAccounts }
    }))
  },

  logout: async <T extends ESocialProvider>(socialProvider: T) => {
    const accountsInStorage = await chromeUtils.getStorage<IAccounts>(
      EStorageKey.ACCOUNTS
    )
    delete accountsInStorage?.[socialProvider]
    await chromeUtils.setStorage(EStorageKey.ACCOUNTS, accountsInStorage)
    URL.revokeObjectURL(getState().accounts[socialProvider]?.avatar || "")
    setState((state) => ({
      accounts: {
        ...state.accounts,
        [socialProvider]: null
      }
    }))
  }
}))

export default useAuthStore
