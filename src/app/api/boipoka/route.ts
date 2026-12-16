import { NextRequest, NextResponse } from "next/server"

const BOIPOKA_BASE_URL = process.env.BOIPOKA_AI_URL || "http://127.0.0.1:5003"

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url)
    const action = searchParams.get("action") || "recommend"
    const q = searchParams.get("q") || ""
    const book = searchParams.get("book") || q
    const topic = searchParams.get("topic") || ""
    const limit = searchParams.get("limit") || "6"

    let targetUrl = ""
    if (action === "suggest") {
        targetUrl = `${BOIPOKA_BASE_URL}/api/search/suggest?q=${encodeURIComponent(q)}&limit=${encodeURIComponent(limit)}`
    } else if (action === "compare") {
        targetUrl = `${BOIPOKA_BASE_URL}/api/compare?q=${encodeURIComponent(q)}`
    } else {
        const params = new URLSearchParams({ limit })
        if (book) params.set("book", book)
        if (topic) params.set("topic", topic)
        targetUrl = `${BOIPOKA_BASE_URL}/api/salesman/recommendations?${params.toString()}`
    }

    try {
        const res = await fetch(targetUrl, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(10000),
        })
        const data = await res.json()
        return NextResponse.json(data, { status: res.status })
    } catch (error: any) {
        return NextResponse.json(
            {
                status: "error",
                error: "BoiPoka AI server is unreachable",
                details: error?.message || "Connection failed",
            },
            { status: 502 }
        )
    }
}

export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const res = await fetch(`${BOIPOKA_BASE_URL}/api/salesman/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(25000),
        })
        const data = await res.json()
        return NextResponse.json(data, { status: res.status })
    } catch (error: any) {
        return NextResponse.json(
            {
                status: "error",
                error: "BoiPoka AI chat is unreachable",
                details: error?.message || "Connection failed",
            },
            { status: 502 }
        )
    }
}
