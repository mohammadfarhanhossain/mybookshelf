"use client"

import { useEffect, useState } from "react"
import { Download, X } from "lucide-react"
import { Button } from "@/components/ui/button"

export function PwaInstaller() {
    const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
    const [showInstallBanner, setShowInstallBanner] = useState(false)

    useEffect(() => {
        // Register service worker
        if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js').catch((err) => {
                    console.warn('Service worker registration failed:', err)
                })
            })
        }

        // Listen for browser install prompt
        const handleBeforeInstall = (e: Event) => {
            e.preventDefault()
            setDeferredPrompt(e)
            setShowInstallBanner(true)
        }

        window.addEventListener('beforeinstallprompt', handleBeforeInstall)

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
        }
    }, [])

    const handleInstall = async () => {
        if (!deferredPrompt) return
        deferredPrompt.prompt()
        const { outcome } = await deferredPrompt.userChoice
        if (outcome === 'accepted') {
            setShowInstallBanner(false)
        }
        setDeferredPrompt(null)
    }

    if (!showInstallBanner) return null

    return (
        <div className="fixed bottom-4 right-4 z-50 bg-card text-card-foreground border shadow-lg rounded-xl p-3.5 max-w-sm flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4">
            <div className="space-y-0.5">
                <div className="font-semibold text-xs flex items-center gap-1.5 text-primary">
                    <Download className="h-3.5 w-3.5" />
                    <span>Install MyBookshelf</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                    Add to your home screen for quick offline access.
                </p>
            </div>
            <div className="flex items-center gap-1.5">
                <Button size="sm" className="h-7 text-xs px-2.5" onClick={handleInstall}>
                    Install
                </Button>
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-muted-foreground"
                    onClick={() => setShowInstallBanner(false)}
                >
                    <X className="h-3.5 w-3.5" />
                </Button>
            </div>
        </div>
    )
}
