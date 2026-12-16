"use client"

import { useState, useRef } from "react"
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { importBooksFromCsv, type ImportResult } from "@/app/actions/import"
import { toast } from "sonner"
import { useRouter } from "next/navigation"

export function ImportLibraryDialog() {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [format, setFormat] = useState<'auto' | 'goodreads' | 'storygraph'>('auto')
    const [file, setFile] = useState<File | null>(null)
    const [isUploading, setIsUploading] = useState(false)
    const [result, setResult] = useState<ImportResult | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selected = e.target.files?.[0]
        if (selected) {
            if (!selected.name.endsWith('.csv')) {
                toast.error("Please select a valid .csv file")
                return
            }
            setFile(selected)
            setResult(null)
        }
    }

    const handleImport = async () => {
        if (!file) {
            toast.error("Please choose a CSV file first")
            return
        }

        setIsUploading(true)
        setResult(null)

        try {
            const text = await file.text()
            const res = await importBooksFromCsv(text, format)
            setResult(res)

            if (res.success) {
                toast.success(`Successfully imported ${res.importedCount} books!`)
                router.refresh()
            } else {
                toast.error(res.error || "Failed to import books.")
            }
        } catch (err: any) {
            toast.error(err.message || "Failed to read CSV file.")
        } finally {
            setIsUploading(false)
        }
    }

    const handleReset = () => {
        setFile(null)
        setResult(null)
        if (fileInputRef.current) {
            fileInputRef.current.value = ""
        }
    }

    return (
        <Dialog open={open} onOpenChange={(val) => {
            setOpen(val)
            if (!val) handleReset()
        }}>
            <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5">
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>Import Library</span>
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-xl flex items-center gap-2">
                        <FileSpreadsheet className="h-5 w-5 text-primary" />
                        Import Library from CSV
                    </DialogTitle>
                    <DialogDescription>
                        Import your existing library from Goodreads or The StoryGraph into MyBookshelf.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    {/* Format Selector */}
                    <div className="space-y-2">
                        <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Source Format
                        </Label>
                        <RadioGroup
                            value={format}
                            onValueChange={(v) => setFormat(v as any)}
                            className="grid grid-cols-3 gap-2"
                        >
                            <div>
                                <RadioGroupItem value="auto" id="fmt-auto" className="peer sr-only" />
                                <Label
                                    htmlFor="fmt-auto"
                                    className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-2.5 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer text-xs"
                                >
                                    Auto-detect
                                </Label>
                            </div>
                            <div>
                                <RadioGroupItem value="goodreads" id="fmt-gr" className="peer sr-only" />
                                <Label
                                    htmlFor="fmt-gr"
                                    className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-2.5 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer text-xs"
                                >
                                    Goodreads
                                </Label>
                            </div>
                            <div>
                                <RadioGroupItem value="storygraph" id="fmt-sg" className="peer sr-only" />
                                <Label
                                    htmlFor="fmt-sg"
                                    className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-2.5 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer text-xs"
                                >
                                    StoryGraph
                                </Label>
                            </div>
                        </RadioGroup>
                    </div>

                    {/* File Dropzone */}
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition ${
                            file ? "border-primary/50 bg-primary/5" : "border-muted hover:border-primary/30"
                        }`}
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv"
                            onChange={handleFileChange}
                            className="hidden"
                        />
                        <div className="flex flex-col items-center justify-center space-y-2">
                            <UploadCloud className={`h-8 w-8 ${file ? "text-primary" : "text-muted-foreground"}`} />
                            {file ? (
                                <div className="space-y-1">
                                    <p className="text-sm font-medium">{file.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {(file.size / 1024).toFixed(1)} KB · Click to change file
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-1">
                                    <p className="text-sm font-medium">Click to upload or drag & drop</p>
                                    <p className="text-xs text-muted-foreground">Accepts .csv exports</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Result Summary */}
                    {result && (
                        <div
                            className={`p-3 rounded-lg border text-xs space-y-1 ${
                                result.success
                                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                                    : "bg-destructive/10 border-destructive/30 text-destructive"
                            }`}
                        >
                            <div className="flex items-center gap-2 font-medium">
                                {result.success ? (
                                    <>
                                        <CheckCircle2 className="h-4 w-4" />
                                        <span>Import completed!</span>
                                    </>
                                ) : (
                                    <>
                                        <AlertCircle className="h-4 w-4" />
                                        <span>Import failed</span>
                                    </>
                                )}
                            </div>
                            <p>
                                {result.importedCount} books imported, {result.skippedCount} rows skipped.
                            </p>
                            {result.error && <p>{result.error}</p>}
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                        {result?.success ? "Close" : "Cancel"}
                    </Button>
                    <Button
                        size="sm"
                        disabled={!file || isUploading}
                        onClick={handleImport}
                        className="gap-1.5"
                    >
                        {isUploading && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                        {isUploading ? "Importing..." : "Start Import"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
