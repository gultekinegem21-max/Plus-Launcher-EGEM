import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Store,
  Globe,
  Plus,
  Check,
  ExternalLink,
  Trash2,
  Loader2,
  Link2,
  RefreshCw,
} from 'lucide-react';
import type { StoredApp } from '../types';
import { iconMap } from './Icons';
import {
  getSiteIconCandidates,
  isFaviconProxyUrl,
  normalizeAppUrl,
  suggestAppName,
} from '../utils/favicon';

interface AppStoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  installedApps: StoredApp[];
  onAddApp: (app: StoredApp) => void;
  onRemoveApp: (id: string) => void;
  onUpdateApp?: (app: StoredApp) => void;
}

const ACCENT_COLORS = [
  '#2563eb', // Blue
  '#7c3aed', // Violet
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#10b981', // Emerald
  '#f97316', // Orange
  '#ef4444', // Red
  '#64748b', // Slate
];

const ICON_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'MoonIcon', label: 'Moon' },
  { id: 'GameIcon', label: 'Game' },
  { id: 'StarIcon', label: 'Star' },
  { id: 'CodeIcon', label: 'Code' },
  { id: 'BrowserIcon', label: 'Web' },
  { id: 'MusicIcon', label: 'Music' },
  { id: 'PhotosIcon', label: 'Photos' },
  { id: 'MailIcon', label: 'Mail' },
  { id: 'ChatIcon', label: 'Chat' },
  { id: 'FilesIcon', label: 'Files' },
  { id: 'MapsIcon', label: 'Maps' },
];

interface SmartSiteIconProps {
  url: string;
  preferredSrc?: string;
  alt: string;
  className?: string;
  fallbackColor?: string;
  fallbackClassName?: string;
}

export const SmartSiteIcon: React.FC<SmartSiteIconProps> = ({
  url,
  preferredSrc,
  alt,
  className = 'w-6 h-6 object-contain rounded',
  fallbackColor,
  fallbackClassName = 'w-4 h-4',
}) => {
  const candidates = useMemo(() => {
    const list = getSiteIconCandidates(url);
    if (preferredSrc && preferredSrc.startsWith('http')) {
      // Let direct high-res origin icons beat a stale third-party proxy URL
      if (isFaviconProxyUrl(preferredSrc)) {
        return Array.from(new Set([...list, preferredSrc]));
      }
      return Array.from(new Set([preferredSrc, ...list]));
    }
    return list;
  }, [url, preferredSrc]);

  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [url, preferredSrc]);

  const currentSrc = candidates[index];

  if (!currentSrc) {
    return <Globe className={fallbackClassName} style={fallbackColor ? { color: fallbackColor } : undefined} />;
  }

  return (
    <img
      key={currentSrc}
      src={currentSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        const img = e.currentTarget;
        const isTinyFallback =
          isFaviconProxyUrl(currentSrc) &&
          img.naturalWidth <= 16 &&
          img.naturalHeight <= 16;
        if ((img.naturalWidth === 0 || isTinyFallback) && index < candidates.length - 1) {
          setIndex((prev) => prev + 1);
        }
      }}
      onError={() => {
        setIndex((prev) => prev + 1);
      }}
      className={className}
    />
  );
};

const AppStoreModal: React.FC<AppStoreModalProps> = ({
  isOpen,
  onClose,
  installedApps,
  onAddApp,
  onRemoveApp,
  onUpdateApp,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [appName, setAppName] = useState('');
  const [isNameEdited, setIsNameEdited] = useState(false);
  const [selectedColor, setSelectedColor] = useState(ACCENT_COLORS[0]);
  const [selectedIconPreset, setSelectedIconPreset] = useState<string>('auto');
  const [debouncedUrl, setDebouncedUrl] = useState<string | null>(null);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [iconStatus, setIconStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [justAdded, setJustAdded] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const lastHostRef = useRef<string | null>(null);

  const parsed = useMemo(() => normalizeAppUrl(urlInput), [urlInput]);
  const candidates = useMemo(
    () => (debouncedUrl ? getSiteIconCandidates(debouncedUrl) : []),
    [debouncedUrl]
  );
  const activeIconUrl = candidates[candidateIndex] || null;

  // Debounce URL changes and auto-suggest app name
  useEffect(() => {
    setJustAdded(false);

    if (!parsed) {
      lastHostRef.current = null;
      setDebouncedUrl(null);
      setCandidateIndex(0);
      setIconStatus('idle');
      if (!isNameEdited) setAppName('');
      return;
    }

    if (lastHostRef.current !== parsed.hostname) {
      lastHostRef.current = parsed.hostname;
      setSelectedIconPreset('auto');
    }

    if (!isNameEdited) {
      setAppName(suggestAppName(parsed.hostname));
    }

    setIconStatus('loading');
    const timer = window.setTimeout(() => {
      setCandidateIndex(0);
      setDebouncedUrl(parsed.url);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [parsed?.url, parsed?.hostname, isNameEdited]);

  // Handle already-cached images where onLoad may have fired immediately
  useEffect(() => {
    if (!activeIconUrl) {
      if (debouncedUrl && candidateIndex >= candidates.length) {
        setIconStatus('error');
      }
      return;
    }

    setIconStatus('loading');
    const img = imgRef.current;
    if (img && img.complete) {
      const isTinyFallback =
        isFaviconProxyUrl(activeIconUrl) &&
        img.naturalWidth <= 16 &&
        img.naturalHeight <= 16 &&
        candidateIndex < candidates.length - 1;
      if (img.naturalWidth > 0 && !isTinyFallback) {
        setIconStatus('loaded');
      } else {
        setCandidateIndex((prev) => prev + 1);
      }
    }
  }, [activeIconUrl, debouncedUrl, candidateIndex, candidates.length]);

  // Reset timeout so a hung favicon endpoint automatically advances to the next candidate
  useEffect(() => {
    if (!activeIconUrl || iconStatus !== 'loading') return;
    const timeout = window.setTimeout(() => {
      setCandidateIndex((prev) => prev + 1);
    }, 3500);
    return () => window.clearTimeout(timeout);
  }, [activeIconUrl, iconStatus]);

  const handleIconLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const isTinyFallback =
      activeIconUrl &&
      isFaviconProxyUrl(activeIconUrl) &&
      img.naturalWidth <= 16 &&
      img.naturalHeight <= 16 &&
      candidateIndex < candidates.length - 1;
    if (img.naturalWidth > 0 && !isTinyFallback) {
      setIconStatus('loaded');
    } else {
      setCandidateIndex((prev) => prev + 1);
    }
  };

  const handleIconError = () => {
    setCandidateIndex((prev) => prev + 1);
  };

  const isAlreadyInstalled = useMemo(() => {
    if (!parsed) return false;
    return installedApps.some((app) => {
      try {
        const existingHost = new URL(app.url).hostname.replace(/^www\./i, '');
        return existingHost.toLowerCase() === parsed.hostname.toLowerCase() && app.url === parsed.url;
      } catch {
        return app.url === parsed.url;
      }
    });
  }, [installedApps, parsed]);

  const handleAddApp = () => {
    if (!parsed) return;
    const finalName = appName.trim() || suggestAppName(parsed.hostname);
    let iconIdentifier: string;
    if (selectedIconPreset !== 'auto' && iconMap[selectedIconPreset]) {
      iconIdentifier = selectedIconPreset;
    } else {
      const fallbackCandidates = getSiteIconCandidates(parsed.url);
      iconIdentifier =
        iconStatus === 'loaded' && activeIconUrl
          ? activeIconUrl
          : fallbackCandidates[0] || 'LinkIcon';
    }

    const newApp: StoredApp = {
      id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: finalName,
      url: parsed.url,
      iconIdentifier,
      color: selectedColor,
    };

    onAddApp(newApp);
    setJustAdded(true);
    setUrlInput('');
    setAppName('');
    setIsNameEdited(false);
    setSelectedIconPreset('auto');
    setDebouncedUrl(null);
    setCandidateIndex(0);
    setIconStatus('idle');

    window.setTimeout(() => {
      setJustAdded(false);
    }, 2000);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-store-title"
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-gradient-to-b from-gray-900/95 via-gray-900/95 to-gray-950/95 border border-white/15 text-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-blue-500/25 via-indigo-500/25 to-purple-500/25 border border-white/15 shadow-inner">
              <Store className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <h2 id="app-store-title" className="text-lg font-bold tracking-tight text-white">
                App Store
              </h2>
              <p className="text-xs text-gray-400">
                Paste any app URL to preview its icon and add it
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close App Store"
            className="p-2 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:bg-gray-700 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent">
          {/* URL Input */}
          <div className="space-y-2">
            <label htmlFor="store-url-input" className="block text-xs font-semibold text-gray-300">
              App URL
            </label>
            <div className="relative flex items-center">
              <Link2 className="w-4 h-4 text-gray-400 absolute left-3.5 pointer-events-none" />
              <input
                id="store-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (!e.target.value.trim()) setIsNameEdited(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && parsed) {
                    e.preventDefault();
                    handleAddApp();
                  }
                }}
                placeholder="e.g. youtube.com or https://github.com"
                className="w-full bg-black/50 border border-white/15 focus:border-blue-500 rounded-2xl pl-10 pr-10 py-3 text-sm text-white placeholder-gray-500 focus:outline-none transition-colors"
                autoFocus
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    setUrlInput('');
                    setAppName('');
                    setIsNameEdited(false);
                    setDebouncedUrl(null);
                    setCandidateIndex(0);
                    setIconStatus('idle');
                  }}
                  aria-label="Clear URL"
                  className="absolute right-3 p-1 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {urlInput.trim() && !parsed && (
              <p className="text-[11px] text-amber-400/90 pl-1">
                Enter a valid domain or URL (for example, <span className="font-mono">example.com</span>).
              </p>
            )}
            {parsed?.wasCleaned && (
              <p className="text-[11px] text-cyan-300/90 pl-1">
                Auto-fixed URL to <span className="font-mono">{parsed.hostname}</span>
              </p>
            )}
          </div>

          {/* Success confirmation */}
          {justAdded && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium animate-in fade-in duration-200">
              <Check className="w-4 h-4 shrink-0" />
              <span>App added to your launcher!</span>
            </div>
          )}

          {/* Live App Icon Preview Card */}
          {parsed ? (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center gap-4">
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center border border-white/15 shadow-lg shrink-0 relative overflow-hidden"
                  style={{ backgroundColor: `${selectedColor}25` }}
                >
                  {selectedIconPreset !== 'auto' && iconMap[selectedIconPreset] ? (
                    React.createElement(iconMap[selectedIconPreset], {
                      className: 'w-9 h-9',
                      style: { color: selectedColor },
                    })
                  ) : (
                    <>
                      {iconStatus === 'loading' && (
                        <Loader2 className="w-5 h-5 animate-spin text-blue-300 absolute" />
                      )}
                      {activeIconUrl && iconStatus !== 'error' && (
                        <img
                          ref={imgRef}
                          key={activeIconUrl}
                          src={activeIconUrl}
                          alt={appName || parsed.hostname}
                          referrerPolicy="no-referrer"
                          onLoad={handleIconLoad}
                          onError={handleIconError}
                          className={`w-10 h-10 object-contain rounded-lg transition-opacity duration-200 ${
                            iconStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                      )}
                      {iconStatus === 'error' && (
                        <Globe className="w-8 h-8" style={{ color: selectedColor }} />
                      )}
                    </>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    type="text"
                    value={appName}
                    onChange={(e) => {
                      setAppName(e.target.value);
                      setIsNameEdited(true);
                    }}
                    placeholder="App Name"
                    className="w-full bg-black/40 border border-white/10 focus:border-blue-500 rounded-lg px-2.5 py-1 text-sm font-semibold text-white focus:outline-none transition-colors"
                  />
                  <div className="flex items-center gap-2 pl-0.5">
                    <p className="text-[11px] text-gray-400 truncate">
                      {parsed.hostname}
                    </p>
                    {selectedIconPreset === 'auto' && iconStatus === 'loading' && (
                      <span className="text-[10px] text-blue-300/80 shrink-0">Finding icon...</span>
                    )}
                    {selectedIconPreset === 'auto' && iconStatus === 'error' && (
                      <span className="text-[10px] text-amber-300/80 shrink-0">Pick an icon below</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Icon picker */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-medium text-gray-400 block">Icon</span>
                <div className="grid grid-cols-6 gap-1.5">
                  {ICON_PRESETS.map((preset) => {
                    const isSelected = selectedIconPreset === preset.id;
                    const PresetComp = preset.id === 'auto' ? Globe : iconMap[preset.id];
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedIconPreset(preset.id)}
                        title={preset.label}
                        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl border text-[9px] font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/25 border-blue-500/60 text-white'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/10 text-gray-400 hover:text-white'
                        }`}
                      >
                        {PresetComp && <PresetComp className="w-4 h-4" />}
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent color selector */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-medium text-gray-400">Tile Color</span>
                <div className="flex items-center gap-1.5">
                  {ACCENT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      aria-label={`Select color ${color}`}
                      className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                        selectedColor === color
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-gray-900 scale-110'
                          : 'hover:scale-110 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddApp}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:via-indigo-500 hover:to-purple-500 active:scale-[0.99] text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isAlreadyInstalled ? 'Add App Again' : 'Add App'}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto">
                <Globe className="w-6 h-6 text-gray-500" />
              </div>
              <p className="text-xs text-gray-400">
                Type a website URL above to see its icon preview here.
              </p>
            </div>
          )}

          {/* Installed Apps List */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Installed Apps
              </h3>
              <span className="text-[11px] text-gray-500">{installedApps.length}</span>
            </div>

            {installedApps.length === 0 ? (
              <p className="text-xs text-gray-500 py-3 text-center">
                No apps installed yet. Add one above to get started.
              </p>
            ) : (
              <div className="space-y-2">
                {installedApps.map((app) => (
                  <div
                    key={app.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 transition-colors"
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ backgroundColor: `${app.color}25` }}
                    >
                      {app.iconIdentifier && iconMap[app.iconIdentifier] && app.iconIdentifier !== 'LinkIcon' ? (
                        React.createElement(iconMap[app.iconIdentifier], {
                          className: 'w-5 h-5',
                          style: { color: app.color },
                        })
                      ) : (
                        <SmartSiteIcon
                          url={app.url}
                          preferredSrc={app.iconIdentifier}
                          alt={app.name}
                          className="w-6 h-6 object-contain rounded"
                          fallbackColor={app.color}
                          fallbackClassName="w-4 h-4"
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{app.name}</p>
                      <p className="text-[10px] text-gray-400 truncate">
                        {app.url.replace(/^https?:\/\/(www\.)?/, '')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onUpdateApp && app.iconIdentifier && iconMap[app.iconIdentifier] && app.iconIdentifier !== 'LinkIcon' && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextCandidates = getSiteIconCandidates(app.url);
                            onUpdateApp({
                              ...app,
                              iconIdentifier: nextCandidates[0] || 'LinkIcon',
                            });
                          }}
                          title="Use site's real icon"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-blue-300 hover:bg-blue-500/10 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => window.open(app.url, '_blank')}
                        title={`Open ${app.name}`}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveApp(app.id)}
                        title={`Remove ${app.name}`}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppStoreModal;
