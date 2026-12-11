'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Header } from './Header';
import { FilterBar } from './FilterBar';
import { ContainerCard } from './ContainerCard';
import { ContainerTable } from './ContainerTable';
import { LogsModal } from './LogsModal';
import { SettingsModal } from './SettingsModal';
import { SetupGuideModal } from './SetupGuideModal';
import { EditUrlModal } from './EditUrlModal';
import { MinimalBoard } from './MinimalBoard';
import { ContainerItem, DashboardSettings, ContainersApiResponse } from '@/types/container';
import { AlertCircle, RefreshCw, Layers } from 'lucide-react';

const DEFAULT_SETTINGS: DashboardSettings = {
  dashboardName: 'Harbor',
  unraidHost: '192.168.0.180',
  refreshInterval: 10,
  dockerHost: '/var/run/docker.sock',
  customUrls: {},
  customCategories: {},
  hiddenContainers: [],
  containerOrder: [],
  useDemoData: false,
};

export function Dashboard() {
  const [settings, setSettings] = useState<DashboardSettings>(DEFAULT_SETTINGS);
  const [containers, setContainers] = useState<ContainerItem[]>([]);
  const [source, setSource] = useState<'socket' | 'tcp' | 'demo'>('demo');
  const [connected, setConnected] = useState<boolean>(false);
  const [dockerVersion, setDockerVersion] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // View & Filter states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'stopped'>('all');
  const [viewMode, setViewMode] = useState<'minimal' | 'grid' | 'table'>('minimal');
  const [editingLayout, setEditingLayout] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'status' | 'memory' | 'cpu' | 'category'>('name');

  // Auto-refresh timer states
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [refreshSecondsLeft, setRefreshSecondsLeft] = useState<number>(10);
  const [isAutoRefreshPaused, setIsAutoRefreshPaused] = useState<boolean>(false);

  // Modals state
  const [logsContainer, setLogsContainer] = useState<ContainerItem | null>(null);
  const [editUrlContainer, setEditUrlContainer] = useState<ContainerItem | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isSetupGuideOpen, setIsSetupGuideOpen] = useState<boolean>(false);

  useEffect(() => {
    document.title = settings.dashboardName || 'Harbor';
  }, [settings.dashboardName]);

  // Load saved preferences from localStorage on mount
  useEffect(() => {
    try {
      const savedSettings = localStorage.getItem('unraid_dashboard_settings');
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings) as Partial<DashboardSettings>;
        setSettings((prev) => ({
          ...prev,
          ...parsed,
          dashboardName: parsed.dashboardName?.trim() || prev.dashboardName,
          hiddenContainers: parsed.hiddenContainers ?? [],
          containerOrder: parsed.containerOrder ?? [],
          customUrls: parsed.customUrls ?? {},
        }));
      }
      const savedViewMode = localStorage.getItem('unraid_dashboard_layout');
      if (savedViewMode === 'minimal' || savedViewMode === 'grid' || savedViewMode === 'table') {
        setViewMode(savedViewMode);
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  // Fetch containers logic
  const fetchContainers = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const url = `/api/containers?unraidHost=${encodeURIComponent(settings.unraidHost)}${
        settings.useDemoData ? '&demo=true' : ''
      }`;
      const res = await fetch(url);
      const data: ContainersApiResponse = await res.json();

      if (data.success) {
        // Apply custom URLs from settings
        const processed = data.containers.map((c) => {
          const customUrl = settings.customUrls[c.id] || settings.customUrls[c.name];
          if (customUrl) {
            return { ...c, webUrl: customUrl, isCustomUrl: true };
          }
          return c;
        });

        setContainers(processed);
        setSource(data.source);
        setConnected(data.connected);
        setDockerVersion(data.dockerVersion);
        setErrorMessage(data.errorMessage || null);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to fetch containers');
    } finally {
      setIsRefreshing(false);
      setRefreshSecondsLeft(settings.refreshInterval);
    }
  }, [settings.unraidHost, settings.useDemoData, settings.customUrls, settings.refreshInterval]);

  // Initial fetch and on settings change
  useEffect(() => {
    fetchContainers();
  }, [fetchContainers]);

  // Auto-refresh countdown loop
  useEffect(() => {
    if (settings.refreshInterval <= 0 || isAutoRefreshPaused) return;

    const interval = setInterval(() => {
      setRefreshSecondsLeft((prev) => {
        if (prev <= 1) {
          fetchContainers();
          return settings.refreshInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [settings.refreshInterval, isAutoRefreshPaused, fetchContainers]);

  // Save settings handler
  const handleSaveSettings = (newSettings: DashboardSettings) => {
    setSettings(newSettings);
    localStorage.setItem('unraid_dashboard_settings', JSON.stringify(newSettings));
    setRefreshSecondsLeft(newSettings.refreshInterval);
  };

  // View mode handler
  const handleViewModeChange = (mode: 'minimal' | 'grid' | 'table') => {
    setViewMode(mode);
    if (mode !== 'minimal') setEditingLayout(false);
    localStorage.setItem('unraid_dashboard_layout', mode);
  };

  const persistLayout = (patch: Partial<DashboardSettings>) => {
    handleSaveSettings({ ...settings, ...patch });
  };

  const orderedNames = (names: string[]) => {
    const rank = new Map(settings.containerOrder.map((name, index) => [name, index]));
    return [...names].sort((a, b) => {
      const ai = rank.has(a) ? rank.get(a)! : Number.MAX_SAFE_INTEGER;
      const bi = rank.has(b) ? rank.get(b)! : Number.MAX_SAFE_INTEGER;
      if (ai !== bi) return ai - bi;
      return a.localeCompare(b);
    });
  };

  const handleReorder = (draggedName: string, targetName: string) => {
    const visible = orderedNames(
      containers
        .filter((container) => !settings.hiddenContainers.includes(container.name))
        .map((container) => container.name)
    );
    const nextVisible = visible.filter((name) => name !== draggedName);
    const targetIndex = nextVisible.indexOf(targetName);
    if (targetIndex < 0) return;
    nextVisible.splice(targetIndex, 0, draggedName);

    const hidden = settings.hiddenContainers.filter((name) => !nextVisible.includes(name));
    const leftovers = settings.containerOrder.filter(
      (name) => !nextVisible.includes(name) && !hidden.includes(name)
    );
    persistLayout({ containerOrder: [...nextVisible, ...leftovers, ...hidden] });
  };

  const handleRemoveShortcut = (name: string) => {
    persistLayout({
      hiddenContainers: settings.hiddenContainers.includes(name)
        ? settings.hiddenContainers
        : [...settings.hiddenContainers, name],
    });
  };

  const handleRestoreShortcut = (name: string) => {
    const visible = orderedNames(
      containers
        .filter((container) => !settings.hiddenContainers.includes(container.name))
        .map((container) => container.name)
    );
    persistLayout({
      hiddenContainers: settings.hiddenContainers.filter((entry) => entry !== name),
      containerOrder: [...visible, name],
    });
  };

  // Save custom container URL
  const handleSaveCustomUrl = (containerId: string, customUrl: string) => {
    const updatedCustomUrls = { ...settings.customUrls, [containerId]: customUrl };
    const updatedSettings = { ...settings, customUrls: updatedCustomUrls };
    handleSaveSettings(updatedSettings);
  };

  // Container Action (Start, Stop, Restart)
  const handleAction = async (containerId: string, action: 'start' | 'stop' | 'restart') => {
    try {
      const res = await fetch(`/api/containers/${containerId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Action failed');
      } else {
        // Quick refresh
        await fetchContainers();
      }
    } catch (err: unknown) {
      alert(`Action error: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
  };

  // Calculate dynamic categories and counts
  const visibleContainers = useMemo(
    () => containers.filter((container) => !settings.hiddenContainers.includes(container.name)),
    [containers, settings.hiddenContainers]
  );

  const hiddenShortcutContainers = useMemo(
    () => containers.filter((container) => settings.hiddenContainers.includes(container.name)),
    [containers, settings.hiddenContainers]
  );

  const categoriesList = useMemo(() => {
    const map = new Map<string, number>();
    visibleContainers.forEach((c) => {
      const cat = c.category || 'Other';
      map.set(cat, (map.get(cat) || 0) + 1);
    });

    const list = Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return [{ name: 'All', count: visibleContainers.length }, ...list];
  }, [visibleContainers]);

  // Filter & Sort containers
  const filteredContainers = useMemo(() => {
    return visibleContainers
      .filter((c) => {
        // Status filter
        if (statusFilter === 'running' && c.state !== 'running') return false;
        if (statusFilter === 'stopped' && c.state === 'running') return false;

        // Category filter
        if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = c.name.toLowerCase().includes(q);
          const matchImage = c.image.toLowerCase().includes(q);
          const matchCategory = c.category.toLowerCase().includes(q);
          const matchDesc = c.description.toLowerCase().includes(q);
          const matchPort = c.ports.some(
            (p) => String(p.publicPort).includes(q) || String(p.privatePort).includes(q)
          );
          if (!matchName && !matchImage && !matchCategory && !matchDesc && !matchPort) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (viewMode === 'minimal') {
          const rank = new Map(settings.containerOrder.map((name, index) => [name, index]));
          const ai = rank.has(a.name) ? rank.get(a.name)! : Number.MAX_SAFE_INTEGER;
          const bi = rank.has(b.name) ? rank.get(b.name)! : Number.MAX_SAFE_INTEGER;
          if (ai !== bi) return ai - bi;
          return a.name.localeCompare(b.name);
        }
        if (sortBy === 'name') {
          return a.name.localeCompare(b.name);
        }
        if (sortBy === 'status') {
          if (a.state === b.state) return a.name.localeCompare(b.name);
          return a.state === 'running' ? -1 : 1;
        }
        if (sortBy === 'memory') {
          const aMem = a.stats?.memoryUsageBytes || 0;
          const bMem = b.stats?.memoryUsageBytes || 0;
          return bMem - aMem;
        }
        if (sortBy === 'cpu') {
          const aCpu = a.stats?.cpuPercent || 0;
          const bCpu = b.stats?.cpuPercent || 0;
          return bCpu - aCpu;
        }
        if (sortBy === 'category') {
          return a.category.localeCompare(b.category);
        }
        return 0;
      });
  }, [visibleContainers, statusFilter, selectedCategory, searchQuery, sortBy, viewMode, settings.containerOrder]);

  return (
    <div className="min-h-screen flex flex-col justify-between">
      {/* Header */}
      <Header
        containers={containers}
        dashboardName={settings.dashboardName}
        onRename={(dashboardName) => persistLayout({ dashboardName })}
        unraidHost={settings.unraidHost}
        source={source}
        connected={connected}
        dockerVersion={dockerVersion}
        isRefreshing={isRefreshing}
        refreshSecondsLeft={refreshSecondsLeft}
        isAutoRefreshPaused={isAutoRefreshPaused}
        onTogglePauseRefresh={() => setIsAutoRefreshPaused(!isAutoRefreshPaused)}
        onManualRefresh={fetchContainers}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenSetupGuide={() => setIsSetupGuideOpen(true)}
      />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 w-full flex-1 py-6">
        {/* Banner notification if Docker is not connected / demo mode */}
        {errorMessage && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 backdrop-blur-md shadow-lg shadow-amber-950/20">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="text-xs sm:text-sm">
                <span className="font-semibold text-amber-100">Notice: </span>
                <span>{errorMessage}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <button
                onClick={() => setIsSetupGuideOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-all"
              >
                View Setup Guide
              </button>
              <button
                onClick={() => setIsSettingsOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold transition-all"
              >
                Settings
              </button>
            </div>
          </div>
        )}

        {/* Filter and Search Bar */}
        <FilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          categories={categoriesList}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          viewMode={viewMode}
          onViewModeChange={handleViewModeChange}
          editing={editingLayout}
          onToggleEdit={() => setEditingLayout((current) => !current)}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          totalFiltered={filteredContainers.length}
          totalContainers={visibleContainers.length}
        />

        {/* Container Listings (Grid or Table) */}
        {filteredContainers.length === 0 && !(viewMode === 'minimal' && editingLayout && hiddenShortcutContainers.length > 0) ? (
          <div className="py-20 text-center glass-card rounded-2xl border border-slate-800/80 p-8 my-8">
            <div className="w-16 h-16 rounded-2xl bg-slate-900 mx-auto flex items-center justify-center border border-slate-800 text-slate-500 mb-4">
              <Layers className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-slate-200 mb-1">
              No containers match your filter
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
              Try adjusting your search query, selecting another category, or clearing the status filter.
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setStatusFilter('all');
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-semibold transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : viewMode === 'minimal' ? (
          <MinimalBoard
            containers={filteredContainers}
            hidden={hiddenShortcutContainers}
            editing={editingLayout}
            onReorder={handleReorder}
            onRemove={handleRemoveShortcut}
            onRestore={handleRestoreShortcut}
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {filteredContainers.map((container) => (
              <ContainerCard
                key={container.id}
                container={container}
                onOpenLogs={(c) => setLogsContainer(c)}
                onAction={handleAction}
                onEditUrl={(c) => setEditUrlContainer(c)}
              />
            ))}
          </div>
        ) : (
          <ContainerTable
            containers={filteredContainers}
            onOpenLogs={(c) => setLogsContainer(c)}
            onAction={handleAction}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="w-full glass-panel border-t border-slate-800/80 px-6 py-4 mt-12 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="flex items-center gap-1.5">
            <span>Powered by</span>
            <strong className="text-orange-400 font-semibold">Unraid OS</strong>
            <span>& Docker Engine</span>
          </p>
          <div className="flex items-center gap-4 text-slate-400">
            <button
              onClick={() => setIsSetupGuideOpen(true)}
              className="hover:text-cyan-400 transition-colors"
            >
              Setup Guide
            </button>
            <span>•</span>
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="hover:text-cyan-400 transition-colors"
            >
              Configure Host ({settings.unraidHost})
            </button>
            <span>•</span>
            <button
              onClick={fetchContainers}
              disabled={isRefreshing}
              className="hover:text-cyan-400 flex items-center gap-1 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <LogsModal
        container={logsContainer}
        onClose={() => setLogsContainer(null)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
      />

      <SetupGuideModal
        isOpen={isSetupGuideOpen}
        onClose={() => setIsSetupGuideOpen(false)}
        unraidHost={settings.unraidHost}
      />

      <EditUrlModal
        container={editUrlContainer}
        onClose={() => setEditUrlContainer(null)}
        onSaveUrl={handleSaveCustomUrl}
      />
    </div>
  );
}
