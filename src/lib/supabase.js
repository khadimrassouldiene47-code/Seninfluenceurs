import { createClient } from '@supabase/supabase-js';
import { defaultInfluencers } from '../data/influencers';
import { defaultArticles } from '../data/news';

const DEFAULT_SUPABASE_URL = 'https://jvkrryakllbxplsynwpt.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_uhIi8GlyGIC7VuFeKgaDbg_xw4JvZM1';

// Allow overriding via localStorage if user configures a new project in Admin
export function getSupabaseCredentials() {
  if (typeof window !== 'undefined') {
    const customUrl = localStorage.getItem('seninfluenceurs_supabase_url');
    const customKey = localStorage.getItem('seninfluenceurs_supabase_key');
    if (customUrl && customKey) {
      return { url: customUrl, key: customKey };
    }
  }
  return {
    url: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || DEFAULT_SUPABASE_URL,
    key: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || DEFAULT_SUPABASE_ANON_KEY
  };
}

const creds = getSupabaseCredentials();
export let supabase = createClient(creds.url, creds.key);

export function reinitSupabaseClient(url, key) {
  if (typeof window !== 'undefined') {
    if (url && key) {
      localStorage.setItem('seninfluenceurs_supabase_url', url);
      localStorage.setItem('seninfluenceurs_supabase_key', key);
    } else {
      localStorage.removeItem('seninfluenceurs_supabase_url');
      localStorage.removeItem('seninfluenceurs_supabase_key');
    }
  }
  const activeCreds = getSupabaseCredentials();
  supabase = createClient(activeCreds.url, activeCreds.key);
  return supabase;
}

const INFLUENCERS_STORAGE_KEY = 'seninfluenceurs_talents_v4';
const CONTACTS_STORAGE_KEY = 'seninfluenceurs_contacts_v1';
const ARTICLES_STORAGE_KEY = 'seninfluenceurs_articles_v1';
export const DEFAULT_INFLUENCER_PHOTO = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&auto=format&fit=crop&q=80';

function safeSetStorage(key, value) {
  if (typeof window === 'undefined') return { ok: true };
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    console.warn(`LocalStorage write failed for ${key}:`, err);
    return { ok: false, error: err?.message || 'Espace de stockage local saturé' };
  }
}

function cleanSocials(socials) {
  if (!socials || typeof socials !== 'object') return {};
  const { _showFollowers, ...rest } = socials;
  return rest;
}

function buildSupabaseSocials(socials, showFollowers) {
  return {
    ...cleanSocials(socials),
    _showFollowers: Boolean(showFollowers)
  };
}

export function normalizeInfluencer(item) {
  if (!item || typeof item !== 'object') return null;
  const rawSocials = item.socials && typeof item.socials === 'object' ? item.socials : {};
  const showFollowers = Boolean(
    item.show_followers ?? item.showFollowers ?? rawSocials._showFollowers ?? false
  );
  const followersCount = parseInt(item.followers_count ?? item.followersCount, 10) || 0;
  return {
    id: String(item.id),
    name: (item.name || '').trim() || 'Créateur',
    category: item.category || 'Influenceurs',
    niche: item.niche || 'Lifestyle',
    followers: item.followers || (followersCount ? String(followersCount) : '100K'),
    followersCount,
    photo: (item.photo || '').trim() || DEFAULT_INFLUENCER_PHOTO,
    verified: item.verified !== undefined ? Boolean(item.verified) : true,
    featured: Boolean(item.featured),
    showFollowers,
    engagementRate: item.engagement_rate || item.engagementRate || '7.5%',
    bio: item.bio || '',
    socials: cleanSocials(rawSocials),
    _pendingSync: Boolean(item._pendingSync)
  };
}

// Initialize local storage seeds if not already present
export function initLocalStorageSeeds() {
  if (typeof window === 'undefined') return;
  // Cleanup old v1/v2/v3 caches to avoid showing 180 old talents
  try {
    localStorage.removeItem('seninfluenceurs_talents_v1');
    localStorage.removeItem('seninfluenceurs_talents_v2');
    localStorage.removeItem('seninfluenceurs_talents_v3');
  } catch {}

  if (localStorage.getItem(INFLUENCERS_STORAGE_KEY) === null) {
    safeSetStorage(INFLUENCERS_STORAGE_KEY, defaultInfluencers);
  }
  if (localStorage.getItem(ARTICLES_STORAGE_KEY) === null) {
    safeSetStorage(ARTICLES_STORAGE_KEY, defaultArticles);
  }
}

// ⚡ Synchronously get cached influencers in 0ms (no network delay)
export function getStoredInfluencers() {
  if (typeof window === 'undefined') return defaultInfluencers;
  try {
    const cached = localStorage.getItem(INFLUENCERS_STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeInfluencer).filter(Boolean);
      }
    }
  } catch {}
  return defaultInfluencers;
}

// Articles helpers (persisted in localStorage + event-synced)
export function getStoredArticles() {
  if (typeof window === 'undefined') return defaultArticles;
  try {
    const cached = localStorage.getItem(ARTICLES_STORAGE_KEY);
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return defaultArticles;
}

export function saveStoredArticles(articles) {
  safeSetStorage(ARTICLES_STORAGE_KEY, articles);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('articles-updated', { detail: articles }));
  }
  return articles;
}

function toSupabaseRow(item) {
  return {
    name: item.name,
    category: item.category,
    niche: item.niche,
    followers: item.followers,
    followers_count: item.followersCount,
    photo: item.photo,
    verified: item.verified,
    featured: item.featured,
    engagement_rate: item.engagementRate,
    bio: item.bio,
    socials: buildSupabaseSocials(item.socials, item.showFollowers)
  };
}

// Push influencers that were created while Supabase was unreachable
// (they only exist in this browser, so other devices — e.g. phones — can't see them).
let pendingSyncPromise = null;
export function syncPendingInfluencers() {
  if (pendingSyncPromise) return pendingSyncPromise;
  pendingSyncPromise = (async () => {
    // Skip items created in the last minute: addInfluencer may still be inserting them
    const pending = getStoredInfluencers().filter(i => {
      const id = String(i.id);
      if (!id.startsWith('local-')) return false;
      const createdAt = Number(id.slice(6));
      return !createdAt || Date.now() - createdAt > 60000;
    });
    let syncedCount = 0;
    for (const item of pending) {
      try {
        const { data, error } = await supabase
          .from('influencers')
          .insert([toSupabaseRow(item)])
          .select('id');
        if (error || !data || !data[0]) {
          console.warn('Sync en attente impossible pour', item.name, error);
          continue;
        }
        const remoteId = String(data[0].id);
        const list = getStoredInfluencers().map(i =>
          String(i.id) === String(item.id) ? { ...i, id: remoteId, _pendingSync: false } : i
        );
        safeSetStorage(INFLUENCERS_STORAGE_KEY, list);
        syncedCount++;
      } catch (e) {
        console.warn('Sync en attente échouée pour', item.name, e);
        break; // network down: retry on next load
      }
    }
    return syncedCount;
  })().finally(() => { pendingSyncPromise = null; });
  return pendingSyncPromise;
}

// Fetch Influencers (returns local cache immediately or refreshes from Supabase)
export async function fetchInfluencers() {
  initLocalStorageSeeds();
  await syncPendingInfluencers();
  const localCurrent = getStoredInfluencers();

  // Background fetch from Supabase
  try {
    const { data, error } = await supabase
      .from('influencers')
      .select('*')
      .order('followers_count', { ascending: false });

    if (!error && Array.isArray(data) && data.length > 0) {
      const formatted = data.map(normalizeInfluencer).filter(Boolean);
      // Preserve any locally created items that have not synced to Supabase yet
      const remoteIds = new Set(formatted.map(i => String(i.id)));
      const unsyncedLocals = localCurrent.filter(
        i => i._pendingSync && !remoteIds.has(String(i.id))
      );
      const merged = [...unsyncedLocals, ...formatted];

      safeSetStorage(INFLUENCERS_STORAGE_KEY, merged);
      return merged;
    }
  } catch (err) {
    console.warn('Supabase not available, using offline cache/seed:', err);
  }

  // Fallback to local storage (0ms)
  return localCurrent;
}

// Create or Add Influencer (Instant 0ms UI update + background Supabase sync)
export async function addInfluencer(influencer) {
  const localTempId = `local-${Date.now()}`;
  let newItem = normalizeInfluencer({
    id: localTempId,
    name: influencer.name,
    category: influencer.category || 'Top influenceurs',
    niche: influencer.niche || 'Lifestyle',
    followers: influencer.followers || '100K',
    followersCount: parseInt(influencer.followersCount, 10) || 100000,
    photo: (influencer.photo || '').trim() || DEFAULT_INFLUENCER_PHOTO,
    verified: influencer.verified ?? true,
    featured: influencer.featured ?? false,
    showFollowers: Boolean(influencer.showFollowers),
    engagementRate: influencer.engagementRate || '8.0%',
    bio: influencer.bio || '',
    socials: influencer.socials || {},
    _pendingSync: true
  });

  // 1. Instant local storage update (0ms latency!)
  const existing = getStoredInfluencers();
  const updated = [newItem, ...existing.filter(i => String(i.id) !== String(newItem.id))];
  const storageRes = safeSetStorage(INFLUENCERS_STORAGE_KEY, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('influencers-updated', { detail: updated }));
  }

  // 2. Persist in Supabase
  let synced = false;
  let syncError = storageRes.ok ? null : storageRes.error;
  try {
    const { data, error } = await supabase.from('influencers').insert([
      {
        name: newItem.name,
        category: newItem.category,
        niche: newItem.niche,
        followers: newItem.followers,
        followers_count: newItem.followersCount,
        photo: newItem.photo,
        verified: newItem.verified,
        featured: newItem.featured,
        engagement_rate: newItem.engagementRate,
        bio: newItem.bio,
        socials: buildSupabaseSocials(newItem.socials, newItem.showFollowers)
      }
    ]).select();

    if (error) {
      console.warn('Supabase insert error:', error);
      syncError = error.message;
    } else if (data && data[0]) {
      synced = true;
      newItem = { ...newItem, id: String(data[0].id), _pendingSync: false };
      const syncedList = updated.map(i => (i.id === localTempId ? newItem : i));
      safeSetStorage(INFLUENCERS_STORAGE_KEY, syncedList);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('influencers-updated', { detail: syncedList }));
      }
    }
  } catch (e) {
    console.warn('Supabase insert failed, saved to local cache:', e);
    syncError = e?.message || 'Erreur réseau Supabase';
  }

  return { ...newItem, _synced: synced, _syncError: syncError };
}

// Update Influencer (Instant 0ms UI update + background Supabase sync)
export async function updateInfluencer(id, updates) {
  const existing = getStoredInfluencers();
  const prevItem = existing.find((item) => String(item.id) === String(id)) || {};
  const mergedItem = normalizeInfluencer({
    ...prevItem,
    ...updates,
    id: String(id),
    photo: (updates.photo || '').trim() || prevItem.photo || DEFAULT_INFLUENCER_PHOTO
  });

  // 1. Instant local storage update (0ms latency!)
  const updated = existing.map((item) => (String(item.id) === String(id) ? mergedItem : item));
  const storageRes = safeSetStorage(INFLUENCERS_STORAGE_KEY, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('influencers-updated', { detail: updated }));
  }

  // 2. Persist in Supabase
  let synced = false;
  let syncError = storageRes.ok ? null : storageRes.error;
  const payload = {
    name: mergedItem.name,
    category: mergedItem.category,
    niche: mergedItem.niche,
    followers: mergedItem.followers,
    followers_count: mergedItem.followersCount,
    photo: mergedItem.photo,
    verified: mergedItem.verified,
    featured: mergedItem.featured,
    engagement_rate: mergedItem.engagementRate,
    bio: mergedItem.bio,
    socials: buildSupabaseSocials(mergedItem.socials, mergedItem.showFollowers)
  };

  try {
    const numericId = !String(id).startsWith('local-') && !isNaN(Number(id)) ? Number(id) : null;
    if (numericId !== null) {
      const { data, error } = await supabase
        .from('influencers')
        .update(payload)
        .eq('id', numericId)
        .select();

      if (error) {
        console.warn('Supabase update error:', error);
        syncError = error.message;
      } else if (data && data.length > 0) {
        synced = true;
        const cleanList = updated.map(item =>
          String(item.id) === String(id) ? { ...mergedItem, _pendingSync: false } : item
        );
        safeSetStorage(INFLUENCERS_STORAGE_KEY, cleanList);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('influencers-updated', { detail: cleanList }));
        }
        return { updated: cleanList, synced: true, error: null };
      }
    }

    // If item was local-only or did not exist in Supabase yet, insert it now
    if (!synced && !syncError) {
      const { data: insData, error: insError } = await supabase
        .from('influencers')
        .insert([payload])
        .select();

      if (insError) {
        syncError = insError.message;
      } else if (insData && insData[0]) {
        synced = true;
        const newRemoteId = String(insData[0].id);
        const cleanList = updated.map(item =>
          String(item.id) === String(id) ? { ...mergedItem, id: newRemoteId, _pendingSync: false } : item
        );
        safeSetStorage(INFLUENCERS_STORAGE_KEY, cleanList);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('influencers-updated', { detail: cleanList }));
        }
        return { updated: cleanList, synced: true, error: null };
      }
    }
  } catch (e) {
    console.warn('Supabase update failed:', e);
    syncError = e?.message || 'Erreur réseau Supabase';
  }
  return { updated, synced, error: syncError };
}

// Rename category across all influencers
export async function updateInfluencersCategory(oldName, newName) {
  const existing = getStoredInfluencers();
  const updated = existing.map(item =>
    (item.category || '').toLowerCase() === oldName.toLowerCase()
      ? { ...item, category: newName }
      : item
  );
  safeSetStorage(INFLUENCERS_STORAGE_KEY, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('influencers-updated', { detail: updated }));
  }
  try {
    await supabase
      .from('influencers')
      .update({ category: newName })
      .eq('category', oldName);
  } catch (e) {
    console.warn('Supabase category rename failed:', e);
  }
  return updated;
}

// Delete Influencer (Instant 0ms UI update + background Supabase sync)
export async function deleteInfluencer(id) {
  // 1. Instant local storage update (0ms latency!)
  const existing = getStoredInfluencers();
  const updated = existing.filter((item) => String(item.id) !== String(id));
  safeSetStorage(INFLUENCERS_STORAGE_KEY, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('influencers-updated', { detail: updated }));
  }

  // 2. Persist delete in Supabase
  let synced = String(id).startsWith('local-');
  let syncError = null;
  if (!synced) {
    try {
      const numericId = !isNaN(Number(id)) ? Number(id) : id;
      const { error } = await supabase.from('influencers').delete().eq('id', numericId);
      if (error) {
        syncError = error.message;
      } else {
        synced = true;
      }
    } catch (e) {
      console.warn('Supabase delete failed:', e);
      syncError = e?.message || 'Erreur réseau Supabase';
    }
  }
  return { updated, synced, error: syncError };
}

// Submit contact / brief
export async function submitContactBrief(contactData) {
  let newContact = {
    id: `local-${Date.now()}`,
    created_at: new Date().toISOString(),
    ...contactData,
    _pendingSync: true
  };

  // Local storage save
  let existing = [];
  try {
    const existingRaw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    existing = existingRaw ? JSON.parse(existingRaw) : [];
    if (!Array.isArray(existing)) existing = [];
  } catch {
    existing = [];
  }
  const updatedLocal = [newContact, ...existing];
  safeSetStorage(CONTACTS_STORAGE_KEY, updatedLocal);

  // Supabase save
  try {
    const { data, error } = await supabase.from('contacts').insert([
      {
        company_name: contactData.companyName,
        contact_name: contactData.contactName,
        email: contactData.email,
        phone: contactData.phone,
        budget: contactData.budget,
        objective: contactData.objective,
        talent_type: contactData.talentType,
        message: contactData.message,
        file_name: contactData.fileName || null
      }
    ]).select();

    if (!error && data && data[0]) {
      const syncedContact = { ...newContact, id: String(data[0].id), _pendingSync: false };
      safeSetStorage(
        CONTACTS_STORAGE_KEY,
        updatedLocal.map(c => (c.id === newContact.id ? syncedContact : c))
      );
      newContact = syncedContact;
    }
  } catch (e) {
    console.warn('Supabase contacts insert error:', e);
  }

  return newContact;
}

// Fetch all contacts (for admin)
export async function fetchContacts() {
  let localContacts = [];
  try {
    const raw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    localContacts = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(localContacts)) localContacts = [];
  } catch {
    localContacts = [];
  }

  try {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data) && data.length > 0) {
      const remoteIds = new Set(data.map(c => String(c.id)));
      const unsyncedLocals = localContacts.filter(
        c => c._pendingSync && !remoteIds.has(String(c.id))
      );
      return [...unsyncedLocals, ...data];
    }
  } catch (e) {
    // fallback
  }

  return localContacts;
}

// Seed / sync all default influencers to Supabase in 1 click
export async function seedSupabaseInfluencers() {
  const rows = defaultInfluencers.map((i) => ({
    name: i.name,
    category: i.category,
    niche: i.niche,
    followers: i.followers,
    followers_count: i.followersCount,
    photo: i.photo,
    verified: i.verified,
    featured: i.featured,
    engagement_rate: i.engagementRate,
    bio: i.bio,
    socials: buildSupabaseSocials(i.socials, i.showFollowers)
  }));

  const { data, error } = await supabase.from('influencers').insert(rows);
  if (error) {
    throw error;
  }
  return data;
}
