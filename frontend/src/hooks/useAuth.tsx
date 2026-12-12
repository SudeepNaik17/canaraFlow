import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiRequest, getStoredToken, setStoredToken } from '../services/api'
import type { UserProfile, UserRole } from '../types'

interface AuthContextValue {
  user: UserProfile | null
  loading: boolean
  login: (identifier: string, password: string, portalRole?: UserRole) => Promise<UserProfile>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  const refreshUser = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const me = await apiRequest<UserProfile>('/api/auth/me')
      setUser(me)
    } catch {
      setStoredToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshUser()
    const handleUnauthorized = () => {
      setStoredToken(null)
      setUser(null)
    }
    window.addEventListener('campusflow:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('campusflow:unauthorized', handleUnauthorized)
  }, [refreshUser])

  const login = async (identifier: string, password: string, portalRole?: UserRole): Promise<UserProfile> => {
    const bodyPayload: Record<string, string> = { identifier, password }
    if (portalRole) bodyPayload.portal_role = portalRole
    const data = await apiRequest<{ access_token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(bodyPayload),
    })
    setStoredToken(data.access_token)
    setUser(data.user)
    return data.user
  }

  const logout = () => {
    setStoredToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
