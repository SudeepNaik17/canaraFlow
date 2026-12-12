import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LogOut,
  Menu,
  X,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { apiRequest } from '../services/api'
import type { NotificationItem } from '../types'

export interface SidebarItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: number | string
  children?: SidebarItem[]
}

interface AppShellProps {
  title: string
  subtitle?: string
  navItems: SidebarItem[]
  activeNav: string
  onSelectNav: (id: string) => void
  children: React.ReactNode
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function AppShell({
  title,
  subtitle,
  navItems,
  activeNav,
  onSelectNav,
  children,
}: AppShellProps) {
  const { user, logout, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const [hoveredRailItem, setHoveredRailItem] = useState<{
    item: SidebarItem
    top: number
  } | null>(null)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [curPwd, setCurPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [pwdErr, setPwdErr] = useState('')
  const [pwdSaving, setPwdSaving] = useState(false)

  const loadNotifications = useCallback(async () => {
    if (!user) return
    try {
      const rows = await apiRequest<NotificationItem[]>('/api/notifications')
      setNotifications(rows)
    } catch {
      // ignore
    }
  }, [user])

  useEffect(() => {
    loadNotifications()
    const timer = setInterval(loadNotifications, 12000)
    return () => clearInterval(timer)
  }, [loadNotifications, activeNav])

  if (!user) return null

  const unreadCount = notifications.filter((n) => !n.is_read).length

  const markRead = async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' })
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
  }

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' })
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const handleMandatoryPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwdErr('')
    setPwdSaving(true)
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: curPwd, new_password: newPwd }),
      })
      setCurPwd('')
      setNewPwd('')
      await refreshUser()
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Failed to update password')
    } finally {
      setPwdSaving(false)
    }
  }

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }))
  }

  const renderSidebar = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed

    return (
      <div
        className={`relative flex flex-col text-slate-100 rounded-[28px] transition-all duration-300 ease-in-out select-none ${
          isCollapsed ? 'w-[84px]' : 'w-[285px]'
        }`}
        style={{
          height: 'calc(100vh - 24px)',
          background: 'linear-gradient(180deg, rgba(68, 58, 49, 0.90) 0%, rgba(46, 39, 33, 0.95) 100%)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          border: '1px solid rgba(255, 248, 240, 0.20)',
          boxShadow: '0 20px 50px rgba(74, 63, 53, 0.28), inset 0 1px 0 rgba(255, 250, 240, 0.14)',
        }}
      >
        {/* Floating Collapse / Expand Toggle on Right Edge */}
        {!isMobile && (
          <button
            type="button"
            onClick={() => {
              setCollapsed((v) => !v)
              setHoveredRailItem(null)
            }}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex items-center justify-center w-7 h-7 rounded-full absolute -right-3.5 top-7 z-30 bg-[#3E352D] hover:bg-[#F5EDE2] text-[#F5EDE2] hover:text-[#2B2520] border border-white/25 shadow-[0_4px_14px_rgba(43,37,32,0.38)] transition-colors cursor-pointer"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}

        {/* Sidebar Header: 3-Dot Window Accent + Brand Avatar + Title */}
        <div className="px-4 pt-4 pb-4 border-b border-white/10">
          <div className="flex items-center justify-between mb-3.5">
            <div className={`flex items-center gap-1.5 ${isCollapsed ? 'mx-auto' : ''}`}>
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56] shadow-[0_0_6px_rgba(255,95,86,0.45)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E] shadow-[0_0_6px_rgba(255,189,46,0.45)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F] shadow-[0_0_6px_rgba(39,201,63,0.45)]" />
            </div>
            {isMobile && (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <Link
            to="/"
            className={`flex items-center gap-3 ${isCollapsed ? 'justify-center' : ''}`}
          >
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#F5EDE2] to-[#D6C5B3] text-[#2B2520] font-extrabold text-base flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(245,237,226,0.3)]">
              C
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-[#FCF9F5] truncate">
                  CampusFlow
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-[#F5EDE2]/15 text-[#F5EDE2] border border-[#F5EDE2]/25">
                    {user.role}
                  </span>
                  <span className="text-[11px] font-mono text-[#E7DFD5]/70 truncate">
                    {user.department_code}
                  </span>
                </div>
              </div>
            )}
          </Link>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto overflow-x-hidden no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon
            const hasChildren = Boolean(item.children && item.children.length > 0)
            const isChildActive = hasChildren && item.children!.some((c) => c.id === activeNav)
            const active = activeNav === item.id || isChildActive
            const isGroupOpen = expandedGroups[item.id] ?? true

            return (
              <div
                key={item.id}
                onMouseEnter={(e) => {
                  if (!isCollapsed) return
                  const rect = e.currentTarget.getBoundingClientRect()
                  setHoveredRailItem({ item, top: rect.top + rect.height / 2 })
                }}
                onMouseLeave={() => {
                  if (!isCollapsed) return
                  setHoveredRailItem((prev) => (prev?.item.id === item.id ? null : prev))
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (hasChildren && !isCollapsed) {
                      toggleGroup(item.id)
                    } else {
                      onSelectNav(item.id)
                      setMobileOpen(false)
                    }
                  }}
                  style={
                    active
                      ? {
                          background:
                            'linear-gradient(90deg, rgba(245, 237, 226, 0.26) 0%, rgba(255, 250, 240, 0.08) 100%)',
                        }
                      : undefined
                  }
                  className={`relative w-full flex items-center ${
                    isCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3.5 px-3.5 py-2.5'
                  } text-sm rounded-xl transition-all duration-200 text-left cursor-pointer group ${
                    active
                      ? 'text-[#FCF9F5] font-semibold shadow-[inset_0_1px_0_rgba(255,250,240,0.16)]'
                      : 'text-[#E7DFD5]/80 hover:text-[#FCF9F5] hover:bg-[#FCF9F5]/[0.08] font-medium'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F5EDE2] shadow-[0_0_12px_rgba(245,237,226,0.75)]" />
                  )}

                  <Icon
                    className={`w-5 h-5 shrink-0 transition-colors ${
                      active ? 'text-[#FCF9F5]' : 'text-[#E7DFD5]/70 group-hover:text-[#FCF9F5]'
                    }`}
                  />

                  {!isCollapsed && (
                    <>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge !== undefined && (
                        <span className="px-1.5 py-0.5 min-w-[20px] text-center text-[10px] font-bold rounded-full bg-[#F5EDE2] text-[#2B2520]">
                          {item.badge}
                        </span>
                      )}
                      {hasChildren && (
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-white/55 transition-transform duration-200 ${
                            isGroupOpen ? 'rotate-90' : ''
                          }`}
                        />
                      )}
                    </>
                  )}
                </button>

                {/* Nested Sub-Items with Tree Connector Line */}
                {!isCollapsed && hasChildren && isGroupOpen && (
                  <div className="relative ml-5 mt-1 pl-3.5 border-l border-white/15 space-y-1">
                    {item.children!.map((sub) => {
                      const subActive = activeNav === sub.id
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            onSelectNav(sub.id)
                            setMobileOpen(false)
                          }}
                          className={`relative w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs rounded-xl transition-colors text-left cursor-pointer ${
                            subActive
                              ? 'bg-white/[0.08] text-white font-semibold'
                              : 'text-white/65 hover:text-white hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="pointer-events-none absolute -left-3.5 top-1/2 -translate-y-1/2 w-3 h-3 border-l border-b border-white/15 rounded-bl-md" />
                          <span className="truncate">{sub.label}</span>
                          {subActive && <ChevronRight className="w-3.5 h-3.5 text-[#A8D5E5] shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        {/* User Profile Footer */}
        <div className="p-3.5 border-t border-white/10">
          <div
            className={`flex items-center ${
              isCollapsed ? 'flex-col gap-2 py-1' : 'justify-between gap-2.5 px-1.5 py-1'
            }`}
          >
            <div className={`flex items-center gap-3 min-w-0 ${isCollapsed ? 'justify-center' : ''}`}>
              <div
                title={`${user.full_name} (${user.role})`}
                className="w-9 h-9 rounded-full bg-white/10 border border-white/20 text-white text-[13px] font-bold flex items-center justify-center shrink-0"
              >
                {getInitials(user.full_name)}
              </div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-white truncate">{user.full_name}</div>
                  <div className="text-[11px] text-white/60 truncate">{user.email}</div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="min-h-screen flex relative"
      style={{
        background: 'linear-gradient(160deg, #9C8E7E 0%, #BCAE9E 35%, #DDD5CB 70%, #EFECE8 100%)',
      }}
    >
      {/* Subtle Studio-Lit Upper Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: 'radial-gradient(ellipse at 70% 15%, rgba(255, 250, 240, 0.45) 0%, transparent 60%)',
        }}
      />

      {/* Desktop Floating Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-3 h-[calc(100vh-24px)] m-3 z-30">
        {renderSidebar(false)}
      </aside>

      {/* Collapsed Rail Floating Hover Pill / Popover */}
      {collapsed && hoveredRailItem && (
        <div
          className="hidden lg:block fixed z-50 left-[108px] -translate-y-1/2"
          style={{ top: hoveredRailItem.top }}
          onMouseEnter={() => setHoveredRailItem(hoveredRailItem)}
          onMouseLeave={() => setHoveredRailItem(null)}
        >
          {hoveredRailItem.item.children && hoveredRailItem.item.children.length > 0 ? (
            <div
              className="w-52 rounded-2xl p-2 text-[#FCF9F5] shadow-[0_16px_40px_rgba(43,37,32,0.42)]"
              style={{
                background: 'linear-gradient(180deg, rgba(68, 58, 49, 0.96) 0%, rgba(46, 39, 33, 0.98) 100%)',
                backdropFilter: 'blur(24px)',
                border: '1px solid rgba(255, 248, 240, 0.2)',
              }}
            >
              <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F5EDE2]">
                {hoveredRailItem.item.label}
              </div>
              <div className="space-y-0.5">
                {hoveredRailItem.item.children.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(sub.id)
                      setHoveredRailItem(null)
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-xl text-left transition-colors cursor-pointer ${
                      activeNav === sub.id
                        ? 'bg-[#FCF9F5]/15 text-[#FCF9F5] font-semibold'
                        : 'text-[#E7DFD5]/80 hover:bg-[#FCF9F5]/10 hover:text-[#FCF9F5]'
                    }`}
                  >
                    <span className="truncate">{sub.label}</span>
                    {activeNav === sub.id && <ChevronRight className="w-3.5 h-3.5 text-[#F5EDE2]" />}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="pointer-events-none px-3.5 py-1.5 rounded-full bg-[#FCF9F5] text-[#2B2520] text-xs font-bold shadow-[0_8px_24px_rgba(43,37,32,0.28)] border border-white/80 whitespace-nowrap flex items-center gap-2">
              <span>{hoveredRailItem.item.label}</span>
              {hoveredRailItem.item.badge !== undefined && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#2B2520] text-[#FCF9F5]">
                  {hoveredRailItem.item.badge}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 m-3">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out">
        <header className="mx-5 sm:mx-7 mt-3 bg-[#FCF9F5]/45 backdrop-blur-xl border border-white/60 rounded-2xl shadow-[0_8px_28px_rgba(74,63,53,0.08)] px-5 sm:px-7 py-4 flex items-center justify-between gap-4 sticky top-3 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 bg-[#FCF9F5]/80 border border-white/70 rounded-xl text-[#2C2621] hover:bg-[#FCF9F5]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-[#2C2621] truncate">{title}</h1>
              {subtitle && <p className="text-[13px] text-[#4A423B] truncate mt-0.5">{subtitle}</p>}
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-[#2C2621] bg-[#FCF9F5]/80 hover:bg-[#FCF9F5]/95 backdrop-blur-md border border-white/70 rounded-full shadow-[0_4px_16px_rgba(74,63,53,0.08)] transition-all cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#2B2520]" />
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-semibold bg-[#2B2520] text-white rounded-full">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#FCF9F5]/95 backdrop-blur-xl border border-white/75 rounded-2xl shadow-[0_18px_45px_rgba(74,63,53,0.16)] z-40 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#D6CEC4]/60 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2B2520]">Dashboard Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] text-[#2B2520] font-medium hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#D6CEC4]/50">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-[#6E655C]">No notifications yet.</div>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <div key={n.id} className={`p-3.5 text-xs ${n.is_read ? 'bg-transparent' : 'bg-[#A8D5E5]/15'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[#2B2520]">{n.title}</span>
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => markRead(n.id)}
                              className="inline-flex items-center gap-0.5 text-[11px] text-[#2B2520] font-medium hover:underline shrink-0"
                            >
                              <Check className="w-3 h-3" />
                              <span>Read</span>
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-[#6E655C] leading-relaxed">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-7 max-w-[1600px] w-full mx-auto portal-warm-theme">{children}</main>
      </div>

      {user.must_change_password && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <form
            onSubmit={handleMandatoryPasswordChange}
            className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-amber-50 border border-amber-200 rounded text-amber-800">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Change Temporary Password</h2>
                <p className="text-xs text-slate-500">
                  First-time login requires setting a personal password before accessing your portal.
                </p>
              </div>
            </div>
            {pwdErr && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800">{pwdErr}</div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Temporary Password</label>
              <input
                type="password"
                required
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Password (min 6 characters)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={pwdSaving}
                className="flex-1 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md"
              >
                {pwdSaving ? 'Updating...' : 'Save New Password'}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Sign Out
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
