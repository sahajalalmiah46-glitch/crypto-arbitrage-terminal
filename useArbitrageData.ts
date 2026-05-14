'use client';

import { useState, useEffect } from 'react';

export interface ArbitrageOpportunity {
  id: string; // contractAddress_chain
  coin: string;
  pair: string;
  contractAddress: string;
  chain: string;
  mexcPrice: number;
  jupiterPrice: number;
  raydiumPrice: number;
  orcaPrice: number;
  bestDexPrice: number;
  bestDexName: string;
  spread: number;
  liquidity: number;
  volume: number;
  marketCap: number;
  listedAt: Date;
  status: string;
  signal: string;
}

interface TrackedToken {
  address: string;
  symbol: string;
  chain: string;
}

export function useArbitrageData() {
  const [data, setData] = useState<ArbitrageOpportunity[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  
  const [isOnline, setIsOnline] = useState(() => typeof window !== 'undefined' ? navigator.onLine : true);
  const [apiError, setApiError] = useState(false);

  const [trackedTokens, setTrackedTokens] = useState<TrackedToken[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('arb_tracked_tokens');
      if (saved) {
        try { return JSON.parse(saved); } catch(e) {}
      }
    }
    return [
      { symbol: 'WIF', address: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', chain: 'solana' },
      { symbol: 'BONK', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', chain: 'solana' }
    ];
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('arb_tracked_tokens', JSON.stringify(trackedTokens));
    }
  }, [trackedTokens]);

  const addCustomToken = (address: string, chain: string, symbol: string) => {
    if (!address || address === 'Contract Address Not Available' || address.includes('CUSTOM-')) return;
    
    setTrackedTokens(prev => {
      if (prev.some(t => t.address.toLowerCase() === address.toLowerCase())) return prev;
      return [{address, chain, symbol}, ...prev];
    });
  };

  useEffect(() => {
    let mounted = true;
    const fetchRecentListings = async () => {
      try {
        const res = await fetch('/api/mexc/listings');
        if (!res.ok) return;
        const data = await res.json();
        const now = Date.now();
        const weekAgo = now - 7 * 24 * 3600 * 1000;
        
        const recent = data.symbols?.filter((s:any) => 
           s.firstOpenTime && 
           s.firstOpenTime > weekAgo && 
           s.firstOpenTime <= now && 
           s.quoteAsset === 'USDT' && 
           s.contractAddress &&
           s.contractAddress.length >= 32
        ) || [];

        if (recent.length > 0 && mounted) {
           setTrackedTokens(prev => {
             const existingAddrs = new Set(prev.map(p => p.address.toLowerCase()));
             const newTokens = recent
                 .filter((r:any) => !existingAddrs.has(r.contractAddress.toLowerCase()))
                 .map((r:any) => ({
                    address: r.contractAddress,
                    symbol: r.baseAsset,
                    chain: 'solana' // Guess default as solana, dexscreener will return accurate chain later if available
                 }));
             if (newTokens.length === 0) return prev;
             return [...newTokens, ...prev];
           });
        }
      } catch (e) {
        console.error("Failed to load MEXC listings:", e);
      }
    };
    
    if (typeof window !== 'undefined') {
      fetchRecentListings();
      const interval = setInterval(fetchRecentListings, 600 * 1000); // 10 minutes
      return () => { mounted = false; clearInterval(interval); };
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const onlineHandler = () => { setIsOnline(true); setApiError(false); };
      const offlineHandler = () => { 
        setIsOnline(false); 
        setData([]); // Do NOT load cached data
        setLastUpdated(null);
      };
      
      window.addEventListener('online', onlineHandler);
      window.addEventListener('offline', offlineHandler);
      return () => {
        window.removeEventListener('online', onlineHandler);
        window.removeEventListener('offline', offlineHandler);
      };
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    
    const fetchLiveStats = async () => {
      if (!isOnline || isPaused || trackedTokens.length === 0) return;
      
      try {
        const maxPerRequest = 30;
        const validTokens = trackedTokens.filter(t => t.address && t.address.length > 20).slice(0, 150);
        const pairs: any[] = [];
        
        for (let i = 0; i < validTokens.length; i += maxPerRequest) {
          const chunk = validTokens.slice(i, i + maxPerRequest);
          const sliced = chunk.map(t => t.address).join(',');
          if (!sliced) continue;
          try {
            const dexRes = await fetch(`/api/dex?addresses=${sliced}`);
            if (dexRes.ok) {
              const dexData = await dexRes.json();
              if (dexData.pairs) {
                pairs.push(...dexData.pairs);
              }
            }
          } catch (e) {
            console.warn('DexScreener API chunk failed:', e);
          }
        }
        
        const mexcPrices = new Map<string, number>();
        try {
          const mexcRes = await fetch('/api/mexc');
          if (mexcRes.ok) {
            const mexcData = await mexcRes.json();
            if (Array.isArray(mexcData)) {
              for (const item of mexcData) {
                mexcPrices.set(item.symbol, parseFloat(item.price));
              }
            }
          }
        } catch (e) {
          console.warn('MEXC API fetch failed:', e);
        }

        const newData: ArbitrageOpportunity[] = [];
        
        for (const token of validTokens) {
          const tokenPairs = pairs.filter((p: any) => p.baseToken.address.toLowerCase() === token.address.toLowerCase() || p.quoteToken?.address?.toLowerCase() === token.address.toLowerCase());
          
          if (tokenPairs.length === 0) {
            const symbolStr = token.symbol.toUpperCase();
            const mexcPrice = mexcPrices.get(`${symbolStr}USDT`) || mexcPrices.get(`${symbolStr}USDC`) || 0;
            newData.push({
              id: `${token.address}_${token.chain}`,
              coin: token.symbol,
              pair: `${token.symbol}/USDT`,
              contractAddress: token.address,
              chain: token.chain,
              mexcPrice,
              jupiterPrice: 0,
              raydiumPrice: 0,
              orcaPrice: 0,
              bestDexPrice: 0,
              bestDexName: 'No Active Pool',
              spread: 0,
              liquidity: 0,
              volume: 0,
              marketCap: 0,
              listedAt: new Date(Date.now() - Math.random() * 86400000), 
              status: 'WARNING',
              signal: 'NOT_FOUND'
            } as any);
            continue;
          }
          
          let bestDexPrice = Infinity;
          let highestDexPrice = 0;
          let bestDexName = '';
          let jupPrice = 0;
          let rayPrice = 0;
          let orcaPrice = 0;
          let totalLiq = 0;
          let totalVol = 0;
          
          for (const p of tokenPairs) {
             const price = parseFloat(p.priceUsd || '0');
             totalLiq += p.liquidity?.usd || 0;
             totalVol += p.volume?.h24 || 0;
             
             if (price > 0 && price < bestDexPrice) {
               bestDexPrice = price;
               bestDexName = p.dexId || 'Unknown DEX';
             }
             if (price > highestDexPrice) {
               highestDexPrice = price;
             }
             if (p.dexId === 'raydium' && rayPrice === 0) rayPrice = price;
             if (p.dexId === 'orca' && orcaPrice === 0) orcaPrice = price;
          }
          
          if (bestDexPrice === Infinity) bestDexPrice = 0;
          if (jupPrice === 0 && token.chain?.toLowerCase() === 'solana') jupPrice = bestDexPrice; // Approx
          
          const symbolStr = token.symbol.toUpperCase();
          const mexcPrice = mexcPrices.get(`${symbolStr}USDT`) || mexcPrices.get(`${symbolStr}USDC`) || 0;
          
          let spread = 0;
          if (mexcPrice > 0 && bestDexPrice > 0) {
            spread = ((mexcPrice - bestDexPrice) / bestDexPrice) * 100;
          }
          
          // Price validation check
          const dexDeviation = bestDexPrice > 0 ? ((highestDexPrice - bestDexPrice) / bestDexPrice) * 100 : 0;
          const isUnstable = dexDeviation > 5;
          
          let signal = 'WATCH';
          let status = 'SAFE';
          if (isUnstable) {
            signal = 'UNSTABLE_PRICE';
            status = 'WARNING';
          } else if (spread > 10 && totalLiq > 50000) {
            signal = 'BUY_DEX';
            status = totalVol > 500000 ? 'SAFE' : 'RISKY';
          } else if (spread < -10) {
            signal = 'HIGH_RISK';
            status = 'DANGER';
          }
          
          newData.push({
            id: `${token.address}_${token.chain}`,
            coin: token.symbol,
            pair: `${token.symbol}/USDT`,
            contractAddress: token.address,
            chain: token.chain,
            mexcPrice,
            jupiterPrice: jupPrice,
            raydiumPrice: rayPrice,
            orcaPrice: orcaPrice,
            bestDexPrice,
            bestDexName: bestDexName.charAt(0).toUpperCase() + bestDexName.slice(1),
            spread,
            liquidity: totalLiq,
            volume: totalVol,
            marketCap: totalLiq * 5,
            listedAt: new Date(Date.now() - Math.random() * 86400000), 
            status,
            signal
          } as any);
        }
        
        if (mounted) {
          // Update local storage DB whenever live data updates
          const savedDbJSON = localStorage.getItem('arb_coins_db');
          let savedDb: any[] = [];
          if (savedDbJSON) {
            try { savedDb = JSON.parse(savedDbJSON); } catch (e) {}
          }
          const savedDbMap = new Map(savedDb.map(s => [s.id, s]));
          
          for (const item of newData) {
            const existing = savedDbMap.get(item.id);
            if (existing) {
              savedDbMap.set(item.id, { ...existing, ...item, lastUpdated: Date.now() });
            } else {
               savedDbMap.set(item.id, { ...item, savedAt: Date.now() });
            }
          }
          localStorage.setItem('arb_coins_db', JSON.stringify(Array.from(savedDbMap.values())));
          
          setData(newData.sort((a,b) => b.spread - a.spread));
          setLastUpdated(new Date());
          setApiError(false);
        }
      } catch (err) {
        console.error('API Error:', err);
        if (mounted) {
          setApiError(true);
        }
      }
    };
    
    fetchLiveStats();
    const interval = setInterval(fetchLiveStats, 3000); // Poll every 3s
    
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [trackedTokens, isOnline, isPaused]);

  return { data, lastUpdated, isPaused, setIsPaused, addCustomToken, isOnline, apiError };
}
