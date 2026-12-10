import { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORY_LABELS } from '../data/sialkotCatalog.ts';
import { DiscoveredLead } from '../types/exportHub.ts';

export type BrowserNotifyPermission = NotificationPermission | 'unsupported';

export interface LeadAlertEvent {
  id: string;
  lead: DiscoveredLead;
  matchCount: number;
  createdAt: string;
  browserPushSent: boolean;
}

interface StoredAlertPrefs {
  enabled: boolean;
  threshold: number;
}

const PREFS_KEY = 'ski_lead_alerts_prefs_v1';

function readStoredPrefs(): StoredAlertPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { enabled: true, threshold: 85 };
    const parsed = JSON.parse(raw);
    const threshold = [80, 85, 90].includes(Number(parsed?.threshold))
      ? Number(parsed.threshold)
      : 85;
    return {
      enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : true,
      threshold,
    };
  } catch {
    return { enabled: true, threshold: 85 };
  }
}

function getBrowserPermission(): BrowserNotifyPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function playSubtleAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.19);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.001, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.08, now + 0.14);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.36);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore if browser blocks audio before user gesture
  }
}

export function useLeadAlerts(options?: {
  onFocusLead?: (lead: DiscoveredLead) => void;
}) {
  const [prefs, setPrefs] = useState<StoredAlertPrefs>(() => readStoredPrefs());
  const [browserPermission, setBrowserPermission] = useState<BrowserNotifyPermission>(() =>
    getBrowserPermission()
  );
  const [activeAlert, setActiveAlert] = useState<LeadAlertEvent | null>(null);
  const [alertHistory, setAlertHistory] = useState<LeadAlertEvent[]>([]);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  useEffect(() => {
    const syncPerm = () => setBrowserPermission(getBrowserPermission());
    window.addEventListener('focus', syncPerm);
    return () => window.removeEventListener('focus', syncPerm);
  }, []);

  const scheduleDismiss = useCallback(() => {
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = window.setTimeout(() => {
      setActiveAlert(null);
    }, 10000);
  }, []);

  const dispatchNativeNotification = useCallback(
    (title: string, body: string, lead?: DiscoveredLead): boolean => {
      if (typeof window === 'undefined' || !('Notification' in window)) return false;
      if (Notification.permission !== 'granted') return false;
      try {
        const notification = new Notification(title, {
          body,
          tag: 'sarwar-khawaja-lead-alert',
        });
        notification.onclick = () => {
          try {
            window.focus();
          } catch {
            // Ignore cross-origin focus error
          }
          if (lead && options?.onFocusLead) {
            options.onFocusLead(lead);
          }
          notification.close();
        };
        return true;
      } catch {
        return false;
      }
    },
    [options]
  );

  const requestBrowserPermission = useCallback(async (): Promise<BrowserNotifyPermission> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      if (result === 'granted') {
        dispatchNativeNotification(
          'Lead Alerts Enabled · Sarwar Khawaja Industries',
          `You will be notified immediately when AI Lead Radar finds buyers scoring ${prefs.threshold}+/100.`
        );
      }
      return result;
    } catch {
      const current = getBrowserPermission();
      setBrowserPermission(current);
      return current;
    }
  }, [dispatchNativeNotification, prefs.threshold]);

  const notifyHighScoringLeads = useCallback(
    (leads: DiscoveredLead[]) => {
      if (!prefs.enabled || !Array.isArray(leads) || leads.length === 0) return;

      const freshHighFit = leads.filter((lead) => {
        if ((lead.leadScore ?? 0) < prefs.threshold) return false;
        const key = `${lead.companyName.trim().toLowerCase()}::${lead.country.trim().toLowerCase()}`;
        if (notifiedKeysRef.current.has(key)) return false;
        return true;
      });

      if (freshHighFit.length === 0) return;

      for (const lead of freshHighFit) {
        const key = `${lead.companyName.trim().toLowerCase()}::${lead.country.trim().toLowerCase()}`;
        notifiedKeysRef.current.add(key);
      }

      const sorted = [...freshHighFit].sort((a, b) => b.leadScore - a.leadScore);
      const top = sorted[0];
      const categoryLabel = CATEGORY_LABELS[top.productCategory] || top.productCategory;

      const title =
        sorted.length === 1
          ? `High-Score Buyer (${top.leadScore}/100): ${top.companyName}`
          : `${sorted.length} High-Score Buyers Matched (Top ${top.leadScore}/100)`;

      const body = `${top.companyName} (${top.country}) · ${categoryLabel} · ${top.sourcingSignal.slice(0, 110)}`;

      const browserPushSent = dispatchNativeNotification(title, body, top);
      playSubtleAlertChime();

      const event: LeadAlertEvent = {
        id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        lead: top,
        matchCount: sorted.length,
        createdAt: new Date().toISOString(),
        browserPushSent,
      };

      setActiveAlert(event);
      setAlertHistory((prev) => [event, ...prev].slice(0, 10));
      scheduleDismiss();
    },
    [dispatchNativeNotification, prefs.enabled, prefs.threshold, scheduleDismiss]
  );

  const sendTestAlert = useCallback(async () => {
    let perm = getBrowserPermission();
    if (perm === 'default') {
      perm = await requestBrowserPermission();
    }

    const sampleLead: DiscoveredLead = {
      id: `test_alert_${Date.now()}`,
      companyName: 'Budo-Sport München GmbH',
      country: 'Germany',
      city: 'Munich',
      buyerType: 'Distributors & Importers',
      productCategory: 'karate-suits',
      website: 'https://example-budo.de',
      contactEmail: '',
      contactPhone: '+49 89 1234567',
      sourcingSignal: 'Seeking WKF 14oz brushed cotton karate gis & custom embroidered belts for Q1.',
      estimatedOrderVolume: '800–1,500 units/quarter',
      fitReason: 'High-volume German martial arts distributor eligible for 0% EU GSP+ duty from Sialkot.',
      leadScore: Math.max(prefs.threshold, 94),
      scoreReasons: ['Verified domain', 'Direct phone/WhatsApp', 'Live Search match'],
      tariffAdvantage: 'EU GSP+ (REX) · 0% Preferential Duty',
      matchedKeyword: 'buy karate suits',
      lat: 48.1351,
      lng: 11.582,
    };

    const browserPushSent =
      perm === 'granted'
        ? dispatchNativeNotification(
            `Lead Alert Test (${sampleLead.leadScore}/100): ${sampleLead.companyName}`,
            `Germany · EU GSP+ 0% Duty · Ready for Sarwar Khawaja Industries outreach.`,
            sampleLead
          )
        : false;

    playSubtleAlertChime();

    const event: LeadAlertEvent = {
      id: `test_${Date.now()}`,
      lead: sampleLead,
      matchCount: 1,
      createdAt: new Date().toISOString(),
      browserPushSent,
    };

    setActiveAlert(event);
    setAlertHistory((prev) => [event, ...prev].slice(0, 10));
    scheduleDismiss();
  }, [dispatchNativeNotification, prefs.threshold, requestBrowserPermission, scheduleDismiss]);

  const dismissActiveAlert = useCallback(() => {
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
    }
    setActiveAlert(null);
  }, []);

  const toggleEnabled = useCallback(() => {
    setPrefs((prev) => ({ ...prev, enabled: !prev.enabled }));
  }, []);

  const setThreshold = useCallback((threshold: number) => {
    setPrefs((prev) => ({ ...prev, threshold }));
  }, []);

  return {
    enabled: prefs.enabled,
    threshold: prefs.threshold,
    browserPermission,
    activeAlert,
    alertHistory,
    toggleEnabled,
    setThreshold,
    requestBrowserPermission,
    notifyHighScoringLeads,
    sendTestAlert,
    dismissActiveAlert,
  };
}
