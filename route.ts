import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const addresses = searchParams.get('addresses');

    if (!addresses) {
      return NextResponse.json({ error: 'Addresses are required' }, { status: 400 });
    }

    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${addresses}`, {
      headers: {
        'Accept': 'application/json',
      },
      next: { revalidate: 5 }
    });

    if (!res.ok) {
      throw new Error(`DexScreener API responded with status: ${res.status}`);
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('DexScreener proxy error:', error);
    return NextResponse.json({ error: 'Failed to fetch DexScreener prices', pairs: [] }, { status: 500 });
  }
}
