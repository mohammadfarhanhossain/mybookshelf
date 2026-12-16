"use client"

import { useEffect, useRef } from "react"

export interface RealtimePostgresChangesPayload<T extends Record<string, any> = Record<string, any>> {
    eventType: 'INSERT' | 'UPDATE' | 'DELETE'
    new: T
    old: Partial<T>
    schema: string
    table: string
}

interface UseRealtimeTableOptions<T extends Record<string, any>> {
    table: string
    event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*'
    schema?: string
    filter?: string
    onInsert?: (payload: RealtimePostgresChangesPayload<T>) => void
    onUpdate?: (payload: RealtimePostgresChangesPayload<T>) => void
    onDelete?: (payload: RealtimePostgresChangesPayload<T>) => void
    onChange?: (payload: RealtimePostgresChangesPayload<T>) => void
}

export function useRealtimeTable<T extends Record<string, any>>({
    table,
    event = '*',
    schema = 'public',
    filter,
    onInsert,
    onUpdate,
    onDelete,
    onChange
}: UseRealtimeTableOptions<T>) {
    const onInsertRef = useRef(onInsert)
    const onUpdateRef = useRef(onUpdate)
    const onDeleteRef = useRef(onDelete)
    const onChangeRef = useRef(onChange)

    useEffect(() => {
        onInsertRef.current = onInsert
        onUpdateRef.current = onUpdate
        onDeleteRef.current = onDelete
        onChangeRef.current = onChange
    })

    // Neon Serverless PostgreSQL uses standard HTTP/WebSocket queries without Supabase Realtime channels.
    // Keep hook signature intact so callers remain compatible.
    useEffect(() => {
        void table
        void event
        void schema
        void filter
    }, [table, event, schema, filter])
}
