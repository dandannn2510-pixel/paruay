/**
 * remoteScannerService.js
 * Bulletproof real-time bridge connecting a smartphone (Handheld Scanner Gun)
 * to an iPad / PC POS terminal (Host Screen) using Supabase Realtime Broadcast.
 *
 * Guarantees:
 *   - Works across 4G/5G/WiFi without needing the same local network
 *   - Bidirectional handshake (`client_join` <-> `host_presence`) so whichever device
 *     opens first pairs reliably within 1-2 seconds
 *   - Honest connection states: never fakes "connected" on phone before Host responds
 *   - `scanId` deduplication prevents duplicate cart additions on retry
 */

import { getSupabaseClient } from '../utils/supabase';

const PAIR_CODE_STORAGE_KEY = 'paruay_pos_pair_code';

export function getOrCreatePairCode() {
  try {
    let code = localStorage.getItem(PAIR_CODE_STORAGE_KEY);
    if (!code || !/^\d{4}$/.test(code)) {
      code = Math.floor(1000 + Math.random() * 9000).toString();
      localStorage.setItem(PAIR_CODE_STORAGE_KEY, code);
    }
    return code;
  } catch {
    return '4821';
  }
}

export function generateNewPairCode() {
  const code = Math.floor(1000 + Math.random() * 9000).toString();
  try {
    localStorage.setItem(PAIR_CODE_STORAGE_KEY, code);
  } catch {
    // ignore
  }
  return code;
}

/**
 * HOST (iPad / PC Cashier Terminal) Channel Controller
 * Stays alive independently of React re-renders (caller passes stable ref-backed callbacks).
 */
export function createScannerHost({
  pairCode,
  hostName = 'หน้าจอขาย (POS)',
  onChannelStateChange,
  onClientStatusChange,
  onBarcodeReceived,
}) {
  const client = getSupabaseClient();
  if (!client) {
    onChannelStateChange?.('unavailable');
    return null;
  }

  const cleanCode = String(pairCode || '').trim();
  const channelName = `pos_scanner_room_${cleanCode}`;
  let isSubscribed = false;
  let destroyed = false;
  const activeClients = new Map(); // clientId -> { name, lastSeen }
  const seenScanIds = new Set();

  const emitClients = () => {
    const list = Array.from(activeClients.values());
    onClientStatusChange?.({
      connected: list.length > 0,
      deviceName: list[0]?.name || '',
      count: list.length,
    });
  };

  const broadcastHostPresence = () => {
    if (!isSubscribed || destroyed) return;
    channel
      .send({
        type: 'broadcast',
        event: 'host_presence',
        payload: { hostName, pairCode: cleanCode, timestamp: Date.now() },
      })
      .catch(() => {});
  };

  const channel = client.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  channel
    .on('broadcast', { event: 'client_join' }, ({ payload }) => {
      if (destroyed) return;
      const cid = payload?.clientId || 'phone';
      activeClients.set(cid, {
        name: payload?.deviceName || 'มือถือสแกนเนอร์',
        lastSeen: Date.now(),
      });
      emitClients();
      broadcastHostPresence();
    })
    .on('broadcast', { event: 'client_heartbeat' }, ({ payload }) => {
      if (destroyed) return;
      const cid = payload?.clientId || 'phone';
      activeClients.set(cid, {
        name: payload?.deviceName || 'มือถือสแกนเนอร์',
        lastSeen: Date.now(),
      });
      emitClients();
      broadcastHostPresence();
    })
    .on('broadcast', { event: 'scan_barcode' }, ({ payload }) => {
      if (destroyed || !payload?.barcode) return;
      if (payload.scanId && seenScanIds.has(payload.scanId)) return;
      if (payload.scanId) {
        seenScanIds.add(payload.scanId);
        if (seenScanIds.size > 200) {
          const first = seenScanIds.values().next().value;
          seenScanIds.delete(first);
        }
      }

      // Ensure client shows connected even if scan arrived before heartbeat
      const cid = payload.clientId || 'phone';
      activeClients.set(cid, {
        name: payload.deviceName || activeClients.get(cid)?.name || 'มือถือสแกนเนอร์',
        lastSeen: Date.now(),
      });
      emitClients();

      const feedback = onBarcodeReceived?.(payload.barcode, payload) || {};
      channel
        .send({
          type: 'broadcast',
          event: 'scan_ack',
          payload: {
            scanId: payload.scanId,
            barcode: payload.barcode,
            success: true,
            found: feedback.found !== false,
            productName: feedback.productName || '',
            price: feedback.price || 0,
            cartCount: feedback.cartCount || 0,
            timestamp: Date.now(),
          },
        })
        .catch(() => {});
    })
    .on('broadcast', { event: 'client_leave' }, ({ payload }) => {
      if (destroyed) return;
      activeClients.delete(payload?.clientId || 'phone');
      emitClients();
    });

  // Periodic presence ping + stale client cleanup
  const presenceTimer = setInterval(() => {
    if (destroyed) return;
    const now = Date.now();
    let changed = false;
    for (const [cid, info] of activeClients.entries()) {
      if (now - info.lastSeen > 26000) {
        activeClients.delete(cid);
        changed = true;
      }
    }
    if (changed) emitClients();
    broadcastHostPresence();
  }, 8000);

  onChannelStateChange?.('connecting');
  channel.subscribe((status) => {
    if (destroyed) return;
    if (status === 'SUBSCRIBED') {
      isSubscribed = true;
      onChannelStateChange?.('ready');
      // Announce immediately so any already-waiting phone connects in <200ms
      broadcastHostPresence();
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      isSubscribed = false;
      onChannelStateChange?.('error');
    } else if (status === 'CLOSED') {
      isSubscribed = false;
      onChannelStateChange?.('closed');
    }
  });

  return {
    sendAck: (ackPayload) => {
      if (isSubscribed && !destroyed) {
        channel
          .send({
            type: 'broadcast',
            event: 'scan_ack',
            payload: ackPayload,
          })
          .catch(() => {});
      }
    },
    destroy: () => {
      destroyed = true;
      clearInterval(presenceTimer);
      try {
        if (isSubscribed) {
          channel
            .send({
              type: 'broadcast',
              event: 'host_closed',
              payload: { timestamp: Date.now() },
            })
            .catch(() => {});
        }
        client.removeChannel(channel);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * CLIENT (Phone Scanner Gun) Channel Controller
 * Sends scanned barcodes to Host POS and confirms real two-way presence.
 */
export function createScannerClient({
  pairCode,
  deviceName = 'มือถือของฉัน',
  onChannelStateChange,
  onHostStatusChange,
  onScanAck,
}) {
  const client = getSupabaseClient();
  if (!client) {
    onChannelStateChange?.('unavailable');
    onHostStatusChange?.({ connected: false, hostName: '', reason: 'ยังไม่ได้ตั้งค่าระบบคลาวด์' });
    return null;
  }

  const cleanCode = String(pairCode || '').trim();
  const clientId = 'phone_' + Math.random().toString(36).substring(2, 9);
  const channelName = `pos_scanner_room_${cleanCode}`;
  let isSubscribed = false;
  let hostConfirmed = false;
  let lastHostSeenAt = 0;
  let destroyed = false;

  const channel = client.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  const announceJoin = () => {
    if (!isSubscribed || destroyed) return;
    channel
      .send({
        type: 'broadcast',
        event: hostConfirmed ? 'client_heartbeat' : 'client_join',
        payload: { clientId, deviceName, timestamp: Date.now() },
      })
      .catch(() => {});
  };

  channel
    .on('broadcast', { event: 'host_presence' }, ({ payload }) => {
      if (destroyed) return;
      hostConfirmed = true;
      lastHostSeenAt = Date.now();
      onHostStatusChange?.({
        connected: true,
        hostName: payload?.hostName || 'หน้าจอขาย (POS)',
      });
    })
    .on('broadcast', { event: 'scan_ack' }, ({ payload }) => {
      if (destroyed) return;
      hostConfirmed = true;
      lastHostSeenAt = Date.now();
      onHostStatusChange?.({
        connected: true,
        hostName: 'หน้าจอขาย (POS)',
      });
      onScanAck?.(payload);
    })
    .on('broadcast', { event: 'host_closed' }, () => {
      if (destroyed) return;
      hostConfirmed = false;
      onHostStatusChange?.({ connected: false, hostName: '' });
    });

  // Fast 2.5s discovery loop while waiting for host, slower 8s heartbeat once confirmed
  let tickCount = 0;
  const pollTimer = setInterval(() => {
    if (destroyed || !isSubscribed) return;
    tickCount += 1;
    if (!hostConfirmed) {
      announceJoin();
    } else {
      if (Date.now() - lastHostSeenAt > 26000) {
        hostConfirmed = false;
        onHostStatusChange?.({ connected: false, hostName: '' });
        announceJoin();
      } else if (tickCount % 3 === 0) {
        announceJoin();
      }
    }
  }, 2500);

  onChannelStateChange?.('connecting');
  channel.subscribe((status) => {
    if (destroyed) return;
    if (status === 'SUBSCRIBED') {
      isSubscribed = true;
      onChannelStateChange?.('ready');
      announceJoin();
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      isSubscribed = false;
      hostConfirmed = false;
      onChannelStateChange?.('error');
      onHostStatusChange?.({ connected: false, hostName: '' });
    } else if (status === 'CLOSED') {
      isSubscribed = false;
      hostConfirmed = false;
      onChannelStateChange?.('closed');
      onHostStatusChange?.({ connected: false, hostName: '' });
    }
  });

  return {
    sendScan: async (barcode) => {
      const scanId = 'scan_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      if (!isSubscribed || destroyed) {
        return { sent: false, hostConfirmed: false, scanId, reason: 'กำลังเชื่อมต่อสัญญาณ...' };
      }
      try {
        const res = await channel.send({
          type: 'broadcast',
          event: 'scan_barcode',
          payload: {
            clientId,
            deviceName,
            scanId,
            barcode: String(barcode).trim(),
            timestamp: Date.now(),
          },
        });
        return { sent: res === 'ok', hostConfirmed, scanId };
      } catch (err) {
        return { sent: false, hostConfirmed, scanId, reason: err?.message || 'ส่งไม่สำเร็จ' };
      }
    },
    destroy: () => {
      destroyed = true;
      clearInterval(pollTimer);
      try {
        if (isSubscribed) {
          channel
            .send({
              type: 'broadcast',
              event: 'client_leave',
              payload: { clientId, timestamp: Date.now() },
            })
            .catch(() => {});
        }
        client.removeChannel(channel);
      } catch {
        // ignore
      }
    },
  };
}
