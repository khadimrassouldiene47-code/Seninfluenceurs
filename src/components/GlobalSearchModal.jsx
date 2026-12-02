import React, { useState, useEffect } from 'react';
import { Search, X, Users, Newspaper, ArrowRight } from 'lucide-react';
import { defaultInfluencers } from '../data/influencers';
import { getStoredArticles } from '../lib/supabase';

export default function GlobalSearchModal({
  isOpen,
  onClose,
  onSelectInfluencer,
  onNavigate,
  influencers = defaultInfluencers,
  darkMode = true
}) {
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState(() => getStoredArticles());

  useEffect(() => {
    const syncArticles = (e) => {
      if (Array.isArray(e?.detail)) setArticles(e.detail);
      else setArticles(getStoredArticles());
    };
    window.addEventListener('articles-updated', syncArticles);
    return () => window.removeEventListener('articles-updated', syncArticles);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const list = Array.isArray(influencers) && influencers.length > 0 ? influencers : defaultInfluencers;
  const q = query.trim().toLowerCase();

  const filteredInfluencers = q
    ? list.filter(
        (i) =>
          (i.name || '').toLowerCase().includes(q) ||
          (i.niche || '').toLowerCase().includes(q) ||
          (i.category || '').toLowerCase().includes(q)
      ).slice(0, 6)
    : list.slice(0, 4);

  const filteredArticles = q
    ? articles.filter(
        (a) =>
          (a.title || '').toLowerCase().includes(q) ||
          (a.category || '').toLowerCase().includes(q)
      ).slice(0, 4)
    : articles.slice(0, 2);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        className={`w-full max-w-2xl glass-dropdown rounded-3xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 ${
          darkMode ? 'border-white/20 bg-[#101218]' : 'border-gray-200 bg-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className={`relative border-b p-4 flex items-center ${darkMode ? 'border-white/10' : 'border-gray-200'}`}>
          <Search className="w-5 h-5 text-brand-400 mr-3" />
          <input
            type="text"
            autoFocus
            placeholder="Rechercher un influenceur, une niche, un article..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`w-full bg-transparent text-sm sm:text-base focus:outline-none ${
              darkMode ? 'text-white placeholder-slate-500' : 'text-gray-900 placeholder-gray-400'
            }`}
          />
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg ${darkMode ? 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-900'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results Area */}
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5">

          {/* Section: Influencers */}
          <div>
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              <Users className="w-3.5 h-3.5 text-brand-400" />
              <span>Influenceurs &amp; Créateurs ({filteredInfluencers.length})</span>
            </div>
            {filteredInfluencers.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredInfluencers.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      onClose();
                      onSelectInfluencer(item);
                    }}
                    className={`flex items-center space-x-3 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      darkMode
                        ? 'bg-white/[0.03] hover:bg-white/[0.08] border-white/5 hover:border-brand-500/30'
                        : 'bg-gray-50 hover:bg-pink-50 border-gray-200 hover:border-brand-300'
                    }`}
                  >
                    <img
                      src={item.photo}
                      alt={item.name}
                      className="w-9 h-9 rounded-lg object-cover"
                      onError={(e) => {
                        e.currentTarget.src = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100";
                      }}
                    />
                    <div className="flex-1 truncate">
                      <div className={`text-xs font-bold truncate ${darkMode ? 'text-white' : 'text-gray-900'}`}>{item.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {item.niche}{item.showFollowers && item.followers ? ` • ${item.followers}` : ` • ${item.category}`}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-2">Aucun influenceur trouvé pour « {query} ».</p>
            )}
          </div>

          {/* Section: Articles */}
          <div>
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              <Newspaper className="w-3.5 h-3.5 text-amber-400" />
              <span>Articles &amp; Médias</span>
            </div>
            {filteredArticles.length > 0 ? (
              <div className="space-y-2">
                {filteredArticles.map((art) => (
                  <div
                    key={art.id}
                    onClick={() => {
                      onClose();
                      onNavigate('news');
                    }}
                    className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between ${
                      darkMode ? 'bg-white/[0.03] hover:bg-white/[0.08] border-white/5' : 'bg-gray-50 hover:bg-gray-100 border-gray-200'
                    }`}
                  >
                    <div>
                      <div className={`text-xs font-semibold line-clamp-1 ${darkMode ? 'text-white' : 'text-gray-900'}`}>{art.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{art.category} • {art.date}</div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0 ml-2" />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-2">Aucun article trouvé.</p>
            )}
          </div>

        </div>

        {/* Footer shortcuts */}
        <div className={`px-4 py-2.5 border-t flex items-center justify-between text-[11px] text-slate-400 ${
          darkMode ? 'bg-white/[0.02] border-white/5' : 'bg-gray-50 border-gray-200'
        }`}>
          <span>Tapez Échap pour quitter</span>
          <span className="text-brand-400 font-medium">www.seninfluenceurs.com</span>
        </div>
      </div>
    </div>
  );
}
