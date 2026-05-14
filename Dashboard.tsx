'use client';

import { useState, useEffect, useRef } from 'react';
import { useArbitrageData } from '@/hooks/useArbitrageData';
import { 
  ArrowUpRight, ArrowDownRight, Activity, Zap, 
  Settings, Clock, Volume2, VolumeX, ShieldAlert,
  Search, BellRing, Filter, Pause, Play, Star, Plus
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const formatCurrency = (value: number) => {
  if (value < 0.01) return `$${value.toFixed(6)}`;
  if (value < 1) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
};

const formatNumber = (num: number) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(2)}K`;
  return num.toString();
};

const playBeep = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.00001, ctx.currentTime + 0.1);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    }
  } catch (e) {
    // Ignore audio errors
  }
};

export default function Dashboard() {
  const { data, lastUpdated, isPaused, setIsPaused, addCustomToken, isOnline, apiError } = useArbitrageData();
  const [minSpread, setMinSpread] = useState(2);
  const [minLiquidity, setMinLiquidity] = useState(50000);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  
  const [newCoinAddress, setNewCoinAddress] = useState('');
  const [newCoinChain, setNewCoinChain] = useState('Solana');
  const [isAddCoinOpen, setIsAddCoinOpen] = useState(false);

  useEffect(() => {
    let handler: NodeJS.Timeout;
    if (searchTerm.length < 2) {
      handler = setTimeout(() => {
        setSearchResults([]);
        setSearchOpen(false);
      }, 0);
      return () => clearTimeout(handler);
    }
    handler = setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(searchTerm)}`);
        if (response.ok) {
          const data = await response.json();
          const pairs = data.pairs || [];
          const uniqueTokens = new Map();
          for (const p of pairs) {
            if (!uniqueTokens.has(p.baseToken.address)) {
              uniqueTokens.set(p.baseToken.address, {
                address: p.baseToken.address,
                symbol: p.baseToken.symbol,
                name: p.baseToken.name,
                chain: p.chainId,
                dex: p.dexId
              });
            }
          }
          setSearchResults(Array.from(uniqueTokens.values()));
          setSearchOpen(true);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsSearching(false);
      }
    }, 500);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Storage for watchlist
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('arb_watchlist');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {}
      }
    }
    return [];
  });

  const saveWatchlist = (newList: string[]) => {
    setWatchlist(newList);
    localStorage.setItem('arb_watchlist', JSON.stringify(newList));
  };
  
  const [activeTab, setActiveTab] = useState<'live_market' | 'history' | 'watchlist'>('live_market');
  const [historyData, setHistoryData] = useState<any[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [historySort, setHistorySort] = useState<'newest' | 'oldest' | 'spread' | 'liquidity'>('newest');
  const itemsPerPage = 30;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const loadHistory = () => {
        const saved = localStorage.getItem('arb_coins_db');
        if (saved) {
          try {
            setHistoryData(JSON.parse(saved));
          } catch(e) {}
        }
      };
      loadHistory();
      const interval = setInterval(loadHistory, 3000);
      return () => clearInterval(interval);
    }
  }, []);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [telegramAlerts, setTelegramAlerts] = useState(true);
  
  const alertedTokens = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Alert logic
    data.forEach(item => {
      if (item.spread > 10 && item.liquidity > 50000) {
        if (!alertedTokens.current.has(item.id)) {
          alertedTokens.current.add(item.id);
          toast.success(`Arbitrage Opportunity: ${item.pair}`, {
            description: `Spread: ${item.spread.toFixed(2)}% | DEX: ${item.bestDexName}`,
            duration: 5000,
          });
          if (soundEnabled) {
            playBeep();
          }
          if (telegramAlerts) {
            fetch('/api/telegram/send', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                coin: item.coin,
                pair: item.pair,
                mexcPrice: item.mexcPrice,
                dexPrice: item.bestDexPrice,
                dexName: item.bestDexName,
                spread: item.spread,
                liquidity: item.liquidity,
                volume: item.volume,
                signal: item.signal,
                riskLevel: item.status
              })
            }).catch(console.error);
          }
        }
      } else {
        alertedTokens.current.delete(item.id); // Reset if it drops below
      }
    });
  }, [data, soundEnabled, telegramAlerts]);

  const toggleWatchlist = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    saveWatchlist(watchlist.includes(id) ? watchlist.filter(x => x !== id) : [...watchlist, id]);
  };

  const copyToClipboard = (text: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    toast.success('Address copied to clipboard', { duration: 2000 });
  };

  let baseData = activeTab === 'history' ? historyData : data;
  
  if (activeTab === 'history') {
    baseData = baseData.sort((a, b) => {
      if (historySort === 'newest') return (b.savedAt || 0) - (a.savedAt || 0);
      if (historySort === 'oldest') return (a.savedAt || 0) - (b.savedAt || 0);
      if (historySort === 'spread') return (b.spread || 0) - (a.spread || 0);
      if (historySort === 'liquidity') return (b.liquidity || 0) - (a.liquidity || 0);
      return 0;
    });
  }

  const matchesFilter = baseData.filter(item => {
    if (activeTab === 'watchlist' && !watchlist.includes(item.id)) return false;
    
    // Allow search across Coin, Symbol, or Address
    if (searchQuery || searchTerm) {
      const q = (searchQuery || searchTerm).toLowerCase();
      const matchSearch = 
           item.pair.toLowerCase().includes(q) 
        || item.coin.toLowerCase().includes(q)
        || item.contractAddress.toLowerCase().includes(q);
      if (!matchSearch) return false;
    }
    
    return item.spread >= minSpread && item.liquidity >= minLiquidity;
  });

  const totalPages = Math.ceil(matchesFilter.length / itemsPerPage);
  const filteredData = activeTab === 'history' 
    ? matchesFilter.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage) 
    : matchesFilter;

  return (
    <div className="flex flex-col h-screen max-w-[1600px] mx-auto p-2 sm:p-4 gap-2 sm:gap-4 overflow-hidden text-[clamp(0.9rem,1.2vw,1rem)] leading-[1.5]">
      
      {/* HEADER */}
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between border-b border-[#1E2128] pb-4 gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-sm bg-panel flex items-center justify-center border border-[#1E2128]">
            <div className="w-4 h-4 bg-[#00FFA3] rounded-full status-pulse shadow-[0_0_8px_#00FFA3]"></div>
          </div>
          <div>
            <h1 className="text-[clamp(1.5rem,2.5vw,2.5rem)] font-[800] tracking-tight text-white font-sans uppercase leading-tight">
              ARBITRAX<span className="text-[#00FFA3]">.PRO</span>
            </h1>
            <div className="flex items-center gap-2 text-[clamp(0.75rem,1vw,0.85rem)] font-mono text-gray-500 uppercase tracking-widest mt-1">
              <span>MEXC: <span className="text-[#00FFA3]">CONNECTED</span></span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-4 bg-panel p-2 rounded-md border border-[#1E2128] w-full md:w-auto">
          <Dialog>
            <DialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 text-gray-500 hover:text-white"
                />
              }
            >
              <Settings className="w-4 h-4" />
            </DialogTrigger>
            <DialogContent className="bg-panel border-[#1E2128] text-white">
              <DialogHeader>
                <DialogTitle className="font-sans uppercase tracking-widest text-[#00FFA3]">Settings</DialogTitle>
              </DialogHeader>
              <div className="space-y-6 pt-4 font-mono text-sm max-h-[80vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[clamp(0.9rem,1.2vw,1rem)]">Telegram Alerts</span>
                    <p className="text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] mt-1 font-sans">Send alerts directly to Telegram automatically</p>
                  </div>
                  <Switch checked={telegramAlerts} onCheckedChange={setTelegramAlerts} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[clamp(0.9rem,1.2vw,1rem)]">Sound Alerts</span>
                    <p className="text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] mt-1 font-sans">Play notification sound when spread exceeds 10%</p>
                  </div>
                  <Switch checked={soundEnabled} onCheckedChange={setSoundEnabled} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[clamp(0.9rem,1.2vw,1rem)]">Notification Frequency</span>
                    <p className="text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] mt-1 font-sans">Instant, Batch (5m), or Hourly</p>
                  </div>
                  <div className="flex gap-2">
                    <span className="px-2 py-1 bg-[#00FFA3] text-black rounded text-[clamp(0.75rem,1vw,0.85rem)] font-bold">Instant</span>
                    <span className="px-2 py-1 bg-black border border-[#1E2128] text-gray-400 rounded text-[clamp(0.75rem,1vw,0.85rem)] hover:text-white cursor-pointer">Batch</span>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[clamp(0.9rem,1.2vw,1rem)]">DEX Sources</span>
                    <p className="text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] mt-1 font-sans">Select which DEXs to monitor</p>
                  </div>
                  <div className="flex gap-2">
                    <span className="px-2 py-1 bg-[#00FFA3] text-black rounded text-[clamp(0.75rem,1vw,0.85rem)] font-bold">Jup</span>
                    <span className="px-2 py-1 bg-[#00FFA3] text-black rounded text-[clamp(0.75rem,1vw,0.85rem)] font-bold">Ray</span>
                    <span className="px-2 py-1 bg-[#00FFA3] text-black rounded text-[clamp(0.75rem,1vw,0.85rem)] font-bold">Orca</span>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="h-8 w-8 p-0 text-gray-500 hover:text-white"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </Button>
          <div className="flex flex-col px-3 border-r border-[#1E2128]">
            <span className="text-[clamp(0.75rem,1vw,0.85rem)] text-gray-500 font-semibold uppercase font-sans tracking-widest whitespace-nowrap">Time</span>
            <span className="text-[clamp(0.75rem,1vw,0.85rem)] font-mono text-gray-300 whitespace-nowrap">
              {lastUpdated ? lastUpdated.toLocaleTimeString(undefined, { hour12: false }) : 'No Data Available'}
            </span>
          </div>
          <div className="flex flex-col px-3 border-r border-[#1E2128]">
            <span className="text-[clamp(0.75rem,1vw,0.85rem)] text-gray-500 font-semibold uppercase font-sans tracking-widest whitespace-nowrap">Opportunities</span>
            <span className="text-[clamp(0.75rem,1vw,0.85rem)] font-mono text-white whitespace-nowrap">{lastUpdated ? filteredData.length : 'No Data Available'}</span>
          </div>
          <div className="px-2 ml-auto">
            <Button 
              variant="outline" 
              size="sm" 
              className={`h-8 border-[#1E2128] text-[clamp(0.75rem,1vw,0.85rem)] uppercase font-bold tracking-widest ${isPaused ? 'text-red-400 bg-red-950/10' : 'bg-black text-gray-300 hover:text-white'}`}
              onClick={() => setIsPaused(!isPaused)}
            >
              {isPaused ? <Play className="w-3 h-3 mr-2" /> : <Pause className="w-3 h-3 mr-2" />}
              {isPaused ? 'RESUME' : 'PAUSE'}
            </Button>
          </div>
        </div>
      </header>

      {/* TABS */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mt-2 gap-4 w-full">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            onClick={() => { setActiveTab('live_market'); setCurrentPage(1); }}
            className={`h-10 px-4 rounded-md font-sans font-bold tracking-wider text-[clamp(0.75rem,1vw,0.85rem)] border text-white shadow-[0_0_10px_rgba(255,255,255,0.05)] ${activeTab === 'live_market' ? 'bg-[#1E2128] border-[#30363d]' : 'bg-transparent border-transparent text-gray-500 hover:text-gray-300'}`}
          >
            📊 Live Mode
          </Button>
          <Button
            variant="ghost"
            onClick={() => { setActiveTab('history'); setCurrentPage(1); }}
            className={`h-10 px-4 rounded-md font-sans font-bold tracking-wider text-[clamp(0.75rem,1vw,0.85rem)] border ${activeTab === 'history' ? 'bg-white text-black border-gray-200 shadow-[0_0_10px_rgba(255,255,255,0.2)]' : 'bg-transparent text-gray-500 border-transparent hover:text-gray-300'}`}
          >
            📜 History Mode
          </Button>
          <Button
            variant="ghost"
            onClick={() => { setActiveTab('watchlist'); setCurrentPage(1); }}
            className={`h-10 px-4 rounded-md font-sans font-bold tracking-wider text-[clamp(0.75rem,1vw,0.85rem)] border ${activeTab === 'watchlist' ? 'bg-[#1E2128] text-[#00FFA3] border-[#00FFA3]/30 glow-green shadow-[0_0_10px_rgba(0,255,163,0.1)]' : 'bg-transparent text-gray-500 border-transparent hover:text-gray-300'}`}
          >
            ⭐ My Watchlist
          </Button>
        </div>
        <Dialog open={isAddCoinOpen} onOpenChange={setIsAddCoinOpen}>
          <DialogTrigger
            render={
              <Button
                variant="outline"
                className="bg-[#00FFA3] text-black font-bold uppercase hover:bg-[#00FFA3]/80 border-none px-4 h-10 w-full md:w-auto text-[clamp(0.75rem,1vw,0.85rem)] tracking-widest font-sans whitespace-nowrap"
              />
            }
          >
            <Plus className="w-4 h-4 mr-2" />
            ADD CUSTOM COIN
          </DialogTrigger>
          <DialogContent className="bg-panel border-[#1E2128] text-white font-mono">
            <DialogHeader>
              <DialogTitle className="font-sans font-bold uppercase tracking-widest text-[#00FFA3]">Track New Coin</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <div className="space-y-2">
                <label className="text-xs text-gray-400">Contract Address</label>
                <Input 
                  placeholder="Enter contract address..." 
                  value={newCoinAddress}
                  onChange={(e) => setNewCoinAddress(e.target.value)}
                  className="bg-black border-[#1E2128] text-white font-mono text-xs focus-visible:ring-[#00FFA3]/50"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-gray-400">Blockchain</label>
                <Select value={newCoinChain} onValueChange={(val) => val && setNewCoinChain(val)}>
                  {/* Select Trigger missing here so added SelectTrigger and SelectContent directly */}
                  <SelectTrigger className="bg-black border-[#1E2128] text-white focus-visible:ring-[#00FFA3]/50">
                    <SelectValue placeholder="Select chain" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#111318] border-[#1E2128] text-white">
                    <SelectItem value="Solana">Solana (SPL)</SelectItem>
                    <SelectItem value="Ethereum">Ethereum (ERC20)</SelectItem>
                    <SelectItem value="BSC">BNB Chain (BEP20)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button 
                className="w-full bg-[#00FFA3] text-black font-bold hover:bg-[#00FFA3]/80 tracking-widest font-sans mt-4"
                onClick={async () => {
                  if (newCoinAddress) {
                    try {
                      // Fetch from dexscreener to get valid symbol
                      const res = await fetch(`/api/search?q=${newCoinAddress}`);
                      const d = await res.json();
                      const pair = d.pairs?.[0];
                      const symbol = pair?.baseToken?.symbol || 'UNKNOWN';
                      addCustomToken(newCoinAddress, newCoinChain, symbol);
                      setIsAddCoinOpen(false);
                      setNewCoinAddress('');
                      toast.success(`Successfully added ${symbol} to tracker`);
                    } catch (e) {
                      toast.error('Failed to validate contract address');
                    }
                  }
                }}
              >
                START TRACKING
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* CONTROLS */}
      <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center w-full">
        <div className="flex-1 flex flex-col md:flex-row gap-4 bg-[#0D0F13] p-3 rounded-md border border-[#1E2128] items-start md:items-center w-full">
          <Filter className="w-4 h-4 text-gray-500 hidden md:block" />
          
          <div className="flex items-center gap-3 md:ml-2 flex-col items-start w-full md:w-[200px]">
             <span className="text-[clamp(0.75rem,1vw,0.85rem)] text-gray-400 font-semibold uppercase tracking-widest flex justify-between w-full">
               Min Spread <span>{minSpread}%</span>
             </span>
             <Slider 
                value={[minSpread]} 
                onValueChange={(v: any) => setMinSpread(Array.isArray(v) ? v[0] : v)} 
                max={20} step={0.5} 
                className="w-full"
              />
          </div>

          <div className="w-full h-[1px] md:w-[1px] md:h-8 bg-[#1E2128] md:mx-2 my-2 md:my-0"></div>
          
          <div className="flex items-center gap-3 flex-col items-start w-full md:w-[200px]">
             <span className="text-[clamp(0.75rem,1vw,0.85rem)] text-gray-400 font-semibold uppercase tracking-widest flex justify-between w-full">
               Min Liquidity <span>${formatNumber(minLiquidity)}</span>
             </span>
             <Slider 
                value={[minLiquidity]} 
                onValueChange={(v: any) => setMinLiquidity(Array.isArray(v) ? v[0] : v)} 
                max={500000} step={10000} 
                className="w-full"
              />
          </div>

          <div className="w-full h-[1px] md:w-[1px] md:h-8 bg-[#1E2128] md:mx-2 my-2 md:my-0"></div>
          
          {activeTab === 'history' && (
            <>
              <div className="flex flex-col items-start w-full md:w-[150px]">
                <span className="text-[clamp(0.75rem,1vw,0.85rem)] text-gray-400 font-semibold uppercase tracking-widest mb-1">
                  Sort By
                </span>
                <Select value={historySort} onValueChange={(val: any) => setHistorySort(val)}>
                  <SelectTrigger className="bg-black border-[#1E2128] text-white h-9 focus-visible:ring-[#00FFA3]/50">
                    <SelectValue placeholder="Sort..." />
                  </SelectTrigger>
                  <SelectContent className="bg-[#111318] border-[#1E2128] text-white">
                    <SelectItem value="newest">Newest First</SelectItem>
                    <SelectItem value="oldest">Oldest First</SelectItem>
                    <SelectItem value="spread">Highest Spread</SelectItem>
                    <SelectItem value="liquidity">Highest Liquidity</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="w-full h-[1px] md:w-[1px] md:h-8 bg-[#1E2128] md:mx-2 my-2 md:my-0"></div>
            </>
          )}

          <div className="relative w-full md:w-64 md:ml-auto flex flex-col">
             <div className="relative flex items-center">
               <Search className="w-4 h-4 absolute left-3 text-gray-500" />
               <Input 
                 placeholder="Search coin from DexScreener/MEXC..." 
                 value={searchTerm}
                 onChange={(e) => setSearchTerm(e.target.value)}
                 onFocus={() => { if (searchResults.length > 0) setSearchOpen(true); }}
                 className="bg-black border-[#1E2128] pl-9 h-10 md:h-9 text-[clamp(0.75rem,1vw,0.85rem)] font-mono focus-visible:ring-[#00FFA3]/50 focus-visible:ring-1 focus-visible:ring-offset-0 text-white w-full"
               />
             </div>
             
             {searchOpen && (
               <div className="absolute top-[110%] left-0 right-0 bg-[#0A0B0D] border border-[#1E2128] rounded-md shadow-2xl z-[100] max-h-64 overflow-y-auto">
                 {isSearching ? (
                   <div className="p-3 text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] text-center font-mono animate-pulse">Searching DEXs & APIs...</div>
                 ) : searchResults.length > 0 ? (
                   searchResults.map((res) => (
                     <div 
                       key={res.address} 
                       className="p-3 hover:bg-[#1E2128] cursor-pointer border-b border-[#1E2128]/50 last:border-none flex flex-col"
                       onClick={() => {
                         // Clear previous coin state, Load fresh data ONLY for selected
                         // Replace active tracked token entirely
                         addCustomToken(res.address, res.chain, res.symbol);
                         setSearchTerm('');
                         setSearchOpen(false);
                         setSearchQuery(''); 
                         toast.success(`Tracking switched to ${res.symbol}`);
                       }}
                     >
                       <div className="flex items-center justify-between">
                         <span className="font-bold text-white font-sans text-[clamp(0.9rem,1.2vw,1rem)]">{res.symbol} <span className="text-gray-500 font-normal ml-1">{res.name}</span></span>
                         <span className="text-[clamp(0.65rem,0.8vw,0.75rem)] bg-[#00FFA3]/10 text-[#00FFA3] px-1 py-0.5 rounded uppercase">{res.chain}</span>
                       </div>
                       <span className="text-[clamp(0.65rem,0.8vw,0.75rem)] text-gray-500 font-mono mt-1">{res.address}</span>
                     </div>
                   ))
                 ) : (
                   <div className="p-3 text-gray-500 text-[clamp(0.75rem,1vw,0.85rem)] text-center font-mono">No results found on DexScreener.</div>
                 )}
               </div>
             )}
          </div>
        </div>
      </div>

      {/* MAIN DATA TABLE */}
      <div className={`flex-1 rounded-md border overflow-x-auto overflow-y-hidden flex flex-col shadow-xl ${activeTab === 'history' ? 'bg-white border-gray-200' : 'bg-panel border-[#1E2128]'}`}>
        <div className="min-w-[1000px] flex-1 flex flex-col pt-0 h-full">
          <div className={`grid grid-cols-12 gap-4 px-4 py-3 border-b text-[clamp(0.75rem,1vw,0.85rem)] uppercase tracking-widest font-semibold sticky top-0 z-10 ${activeTab === 'history' ? 'bg-[#f8f9fa] border-gray-200 text-[#555555]' : 'bg-[#0A0B0D] border-[#1E2128] text-gray-500'}`}>
            <div className="col-span-3 flex items-center gap-2">
              Coin / Pair
            </div>
            <div className="col-span-1 text-right">MEXC ($)</div>
            <div className="col-span-1 text-right">Jupiter ($)</div>
            <div className="col-span-1 text-right">Raydium ($)</div>
            <div className="col-span-1 text-right">Orca ($)</div>
            <div className="col-span-1 text-right">Spread (%)</div>
            <div className="col-span-1 text-right">Liquidity</div>
            <div className="col-span-1 text-right">24h Vol</div>
            <div className="col-span-2 text-right">Signal</div>
          </div>
          
          <div className="overflow-y-auto flex-1 p-2 space-y-1 h-full">
            {!isOnline && activeTab === 'live_market' ? (
              <div className="py-20 flex flex-col items-center justify-center text-red-500">
                <Activity className="w-8 h-8 mb-4 opacity-50" />
                <p className="font-sans font-bold text-[clamp(1.1rem,1.5vw,1.3rem)] uppercase tracking-wider text-center px-4">⚠ No Internet Connection. Please check your network.</p>
              </div>
            ) : apiError && activeTab === 'live_market' ? (
              <div className="py-20 flex flex-col items-center justify-center text-red-400">
                <Activity className="w-8 h-8 mb-4 opacity-50 animate-pulse" />
                <p className="font-sans font-bold text-[clamp(1.1rem,1.5vw,1.3rem)] uppercase tracking-wider mb-2 text-center">Failed to fetch live data</p>
                <p className="font-mono text-[clamp(0.75rem,1vw,0.85rem)] text-gray-500">Retrying...</p>
              </div>
            ) : filteredData.length === 0 ? (
              <div className="py-20 flex flex-col items-center justify-center text-gray-500">
                <Activity className="w-8 h-8 mb-2 opacity-50" />
                <p className="font-mono text-[clamp(0.75rem,1vw,0.85rem)] uppercase text-center">No Data Available</p>
              </div>
            ) : (
              filteredData.map((item, idx) => {
                const isWatched = watchlist.includes(item.id);
                return (
                <div 
                  key={item.id} 
                  className={`grid grid-cols-12 gap-4 px-4 py-3 items-center rounded text-[clamp(0.75rem,1vw,0.85rem)] font-mono transition-colors
                    ${activeTab === 'history' ? 
                      (idx % 2 === 0 ? 'bg-gray-50' : 'bg-white') + ' hover:bg-gray-100 border border-transparent cursor-pointer group text-[#111111]' 
                      : 
                      (idx % 2 === 0 ? 'bg-[#162923]/10' : 'bg-transparent') + ' hover:bg-[#1A1C23] border border-transparent hover:border-gray-700 cursor-pointer group text-white'
                    }
                    ${item.status === 'DANGER' ? (activeTab === 'history' ? 'bg-red-50' : 'bg-red-950/10') : ''}
                  `}
                >
                {/* Pair */}
                <div className="col-span-3 flex items-center gap-2">
                  <button onClick={(e) => toggleWatchlist(item.id, e)} className="focus:outline-none">
                    <Star className={`w-4 h-4 transition-colors ${isWatched ? 'fill-[#00FFA3] text-[#00FFA3]' : (activeTab === 'history' ? 'text-gray-400 hover:text-gray-600' : 'text-gray-600 hover:text-white')}`} />
                  </button>
                  <div className="flex items-center gap-2">
                    <div className="flex flex-col">
                      <span className={`font-bold font-sans text-[clamp(0.9rem,1.2vw,1rem)] ${activeTab === 'history' ? 'text-[#111111]' : 'text-white'}`}>{item.pair} <span className={`text-[clamp(0.65rem,0.8vw,0.75rem)] ml-1 px-1 py-0.5 rounded uppercase ${activeTab === 'history' ? 'text-blue-600 bg-blue-100' : 'text-[#00FFA3] bg-[#00FFA3]/10'}`}>{item.chain}</span></span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={`text-[clamp(0.65rem,0.8vw,0.75rem)] font-mono ${activeTab === 'history' ? 'text-[#555555]' : 'text-gray-500'}`}>
                          {item.contractAddress && item.contractAddress.length > 10 ? `${item.contractAddress.substring(0, 6)}...${item.contractAddress.substring(item.contractAddress.length - 4)}` : 'Address Not Available'}
                        </span>
                        {item.contractAddress && item.contractAddress.length > 10 && (
                          <div
                            className={`text-[clamp(0.65rem,0.8vw,0.75rem)] border px-1.5 py-0.5 rounded cursor-pointer transition-colors ${activeTab === 'history' ? 'bg-gray-100 border-gray-300 text-gray-500 hover:text-black hover:bg-gray-200' : 'bg-black border-gray-700 text-gray-400 hover:text-white hover:bg-gray-800'}`}
                            onClick={(e) => copyToClipboard(item.contractAddress, e)}
                          >
                            COPY
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* MEXC Price */}
                <div className={`col-span-1 text-right font-bold relative ${activeTab === 'history' ? 'text-[#111111]' : 'text-white'}`}>
                  {item.mexcPrice > 0 ? (
                    `$${formatCurrency(item.mexcPrice)}`
                  ) : (
                    <span className={`text-[clamp(0.65rem,0.8vw,0.75rem)] font-normal px-1 rounded ${activeTab === 'history' ? 'text-gray-500 bg-gray-200' : 'text-gray-500 bg-[#1e2128]'}`}>NOT LISTED</span>
                  )}
                </div>
                
                {/* DEX Price: Jupiter */}
                <div className={`col-span-1 text-right ${activeTab === 'history' ? 'text-green-600' : 'text-[#00FFA3]'}`}>
                  {item.jupiterPrice > 0 ? `$${formatCurrency(item.jupiterPrice)}` : <span className={`text-[clamp(0.55rem,0.7vw,0.65rem)] px-1 rounded ${activeTab === 'history' ? 'text-gray-500 bg-gray-200' : 'text-gray-500 bg-[#1e2128]'}`}>NOT AVAIL</span>}
                </div>
                
                {/* DEX Price: Raydium */}
                <div className={`col-span-1 text-right ${activeTab === 'history' ? 'text-purple-600' : 'text-purple-400'}`}>
                  {item.raydiumPrice > 0 ? `$${formatCurrency(item.raydiumPrice)}` : <span className={`text-[clamp(0.55rem,0.7vw,0.65rem)] px-1 rounded ${activeTab === 'history' ? 'text-gray-500 bg-gray-200' : 'text-gray-500 bg-[#1e2128]'}`}>NOT AVAIL</span>}
                </div>
                
                {/* DEX Price: Orca */}
                <div className={`col-span-1 text-right ${activeTab === 'history' ? 'text-blue-600' : 'text-blue-400'}`}>
                  {item.orcaPrice > 0 ? `$${formatCurrency(item.orcaPrice)}` : <span className={`text-[clamp(0.55rem,0.7vw,0.65rem)] px-1 rounded ${activeTab === 'history' ? 'text-gray-500 bg-gray-200' : 'text-gray-500 bg-[#1e2128]'}`}>NOT AVAIL</span>}
                </div>
                
                {/* Spread */}
                <div className="col-span-1 text-right font-bold flex items-center justify-end">
                  {item.mexcPrice === 0 || item.bestDexPrice === 0 ? (
                    <span className="text-gray-500">-</span>
                  ) : item.spread > 0 ? (
                    <span className={activeTab === 'history' ? 'text-green-600' : 'text-[#00FFA3] glow-green'}>
                      +{item.spread.toFixed(2)}%
                    </span>
                  ) : (
                    <span className={activeTab === 'history' ? 'text-red-600' : 'text-red-500 glow-red'}>
                      {item.spread.toFixed(2)}%
                    </span>
                  )}
                </div>
                
                {/* Liquidity */}
                <div className={`col-span-1 text-right ${activeTab === 'history' ? 'text-[#555555]' : 'text-gray-400'}`}>
                  ${formatNumber(item.liquidity)}
                </div>
                
                {/* Volume */}
                <div className={`col-span-1 text-right ${activeTab === 'history' ? 'text-[#555555]' : 'text-gray-400'}`}>
                  ${formatNumber(item.volume)}
                </div>
                
                {/* Action */}
                <div className="col-span-2 flex justify-end">
                   {item.signal === 'BUY_DEX' ? (
                     <span className={`${activeTab === 'history' ? 'bg-blue-600 text-white' : 'bg-[#00FFA3] text-black'} font-bold px-3 py-1 rounded text-[clamp(0.65rem,0.8vw,0.75rem)] font-sans`}>
                       BUY DEX
                     </span>
                   ) : item.signal === 'HIGH_RISK' ? (
                     <span className={`bg-red-500 text-white font-bold px-3 py-1 rounded text-[clamp(0.65rem,0.8vw,0.75rem)] font-sans`}>
                       DANGER
                     </span>
                   ) : item.signal === 'UNSTABLE_PRICE' ? (
                     <span className={`bg-orange-500 text-white font-bold px-3 py-1 rounded text-[clamp(0.65rem,0.8vw,0.75rem)] font-sans`}>
                       UNSTABLE
                     </span>
                   ) : item.signal === 'NOT_FOUND' ? (
                     <span className={`${activeTab === 'history' ? 'bg-gray-100 text-[#555555] border-[#ccc]' : 'bg-gray-800 text-gray-400 border-gray-700'} font-bold px-3 py-1 rounded text-[clamp(0.65rem,0.8vw,0.75rem)] font-sans border`}>
                       NOT LISTED
                     </span>
                   ) : (
                     <span className={`border font-bold px-3 py-1 rounded text-[clamp(0.65rem,0.8vw,0.75rem)] font-sans ${activeTab === 'history' ? 'border-gray-300 text-[#555555]' : 'border-gray-600 text-gray-400'}`}>
                       WATCH
                     </span>
                   )}
                </div>
              </div>
            );
          })
          )}
        </div>
        {totalPages > 1 && (
          <div className={`p-4 flex items-center justify-between border-t ${activeTab === 'history' ? 'bg-[#f8f9fa] border-gray-200' : 'bg-[#000000] border-[#1E2128]'}`}>
            <Button
              variant="outline"
              className={`font-semibold ${activeTab === 'history' ? 'bg-white text-black border-gray-300 hover:bg-gray-100 hover:text-black' : 'bg-[#1E2128] text-white border-transparent hover:bg-white hover:text-black'}`}
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)}
            >
              Previous
            </Button>
            <span className={`font-mono text-sm ${activeTab === 'history' ? 'text-[#555555]' : 'text-gray-400'}`}>
              Page {currentPage} of {totalPages}
            </span>
            <Button
               variant="outline"
               className={`font-semibold ${activeTab === 'history' ? 'bg-white text-black border-gray-300 hover:bg-gray-100 hover:text-black' : 'bg-[#1E2128] text-white border-transparent hover:bg-white hover:text-black'}`}
               disabled={currentPage === totalPages}
               onClick={() => setCurrentPage(p => p + 1)}
            >
              Next
            </Button>
          </div>
        )}
        </div>
      </div>
      
    </div>
  );
}
