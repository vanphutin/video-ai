import { create } from 'zustand'
import type { TokenStatsResponse, KVStore, KeysUpdateRequest } from '../types'
import {
  getTokenStats as apiGetTokenStats,
  updateApiKeys as apiUpdateApiKeys,
  resetTokenStats as apiResetTokenStats,
} from '../api/tokenManager'
import {
  getKV as apiGetKV,
  setKV as apiSetKV,
  deleteKV as apiDeleteKV,
} from '../api/processing'

interface SettingsState {
  tokenStats: TokenStatsResponse | null
  kv: KVStore
  loading: boolean

  loadTokenStats: () => Promise<void>
  updateKeys: (keys: KeysUpdateRequest) => Promise<void>
  resetStats: () => Promise<void>
  loadKV: () => Promise<void>
  setKV: (key: string, value: string) => Promise<void>
  deleteKV: (key: string) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set) => ({
  tokenStats: null,
  kv: {},
  loading: false,

  async loadTokenStats() {
    set({ loading: true })
    try {
      const tokenStats = await apiGetTokenStats()
      set({ tokenStats, loading: false })
    } catch (err) {
      set({ loading: false })
      throw err
    }
  },

  async updateKeys(keys) {
    // NEVER write raw API key values to localStorage
    await apiUpdateApiKeys(keys)
  },

  async resetStats() {
    await apiResetTokenStats()
    set({ tokenStats: null })
  },

  async loadKV() {
    set({ loading: true })
    try {
      const kv = await apiGetKV()
      set({ kv, loading: false })
    } catch (err) {
      set({ loading: false })
      throw err
    }
  },

  async setKV(key, value) {
    await apiSetKV(key, value)
    set((state) => ({ kv: { ...state.kv, [key]: value } }))
  },

  async deleteKV(key) {
    await apiDeleteKV(key)
    set((state) => {
      const newKv = { ...state.kv }
      delete newKv[key]
      return { kv: newKv }
    })
  },
}))
