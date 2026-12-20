"use client"

import { useState, useEffect, useRef } from "react";
import { X, ImageIcon, Loader2, Upload, Camera } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_DIMENSION = 1200;

// Resize + re-encode large images client-side so uploads stay small and well
// under serverless request body limits.
async function prepareImage(file: File): Promise<File> {
    if (file.type === "image/gif") return file;

    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            bitmap.close();
            return file;
        }
        // White backdrop so transparent PNGs don't turn black in WebP/JPEG.
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", 0.85)
        );
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], "image.webp", { type: "image/webp" });
    } catch {
        return file;
    }
}

async function uploadImage(file: File): Promise<string> {
    const prepared = await prepareImage(file);
    if (prepared.size > MAX_UPLOAD_BYTES) {
        throw new Error("Image is too large even after compression");
    }
    const body = new FormData();
    body.append("file", prepared);
    const response = await fetch("/api/upload/image", { method: "POST", body });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.url) {
        throw new Error(payload?.error || "Upload failed");
    }
    return payload.url as string;
}

interface ImageUploadProps {
    value?: string;
    onChange: (url?: string) => void;
}

export function ImageUpload({ value, onChange }: ImageUploadProps) {
    const [isUploading, setIsUploading] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith('image/')) {
            toast.error("Please select an image file");
            return;
        }

        // Validate file size (4MB max)
        if (file.size > 4 * 1024 * 1024) {
            toast.error("Image must be less than 4MB");
            return;
        }

        // Show preview immediately
        const objectUrl = URL.createObjectURL(file);
        setPreview(objectUrl);

        // Upload to Neon-backed image store
        setIsUploading(true);
        try {
            const url = await uploadImage(file);
            setPreview(null);
            onChange(url);
            toast.success("Image uploaded successfully");
        } catch (error: unknown) {
            console.error("Upload error:", error);
            const errorMessage = error instanceof Error ? error.message : "Upload failed";
            toast.error(errorMessage);
            setPreview(null);
        } finally {
            setIsUploading(false);
            // Reset input so same file can be selected again
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const startCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
            }
            streamRef.current = stream;
        } catch (err) {
            console.error("Error accessing camera:", err);
            toast.error("Could not access camera");
            setIsCameraOpen(false);
        }
    };

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        setIsCameraOpen(false);
    };

    const captureImage = () => {
        if (!videoRef.current || !canvasRef.current) return;

        const context = canvasRef.current.getContext('2d');
        if (!context) return;

        // Set canvas dimensions to match video
        canvasRef.current.width = videoRef.current.videoWidth;
        canvasRef.current.height = videoRef.current.videoHeight;

        // Draw video frame to canvas
        context.drawImage(videoRef.current, 0, 0);

        // Convert to blob/file
        canvasRef.current.toBlob((blob) => {
            if (!blob) return;
            const file = new File([blob], "camera-capture.jpg", { type: "image/jpeg" });

            // Re-use existing upload logic
            // Create a fake event object to reuse handleFileSelect or just extract the logic
            // For simplicity, let's extract the core logic or just mock the event
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(file);

            // Create a synthetic event
            const event = {
                target: {
                    files: dataTransfer.files
                }
            } as unknown as React.ChangeEvent<HTMLInputElement>;

            handleFileSelect(event);
            stopCamera();
        }, 'image/jpeg');
    };

    // Clean up stream on unmount
    useEffect(() => {
        return () => {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(track => track.stop());
            }
        };
    }, []);

    const handleRemove = () => {
        onChange("");
        setPreview(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const displayImage = value || preview;

    if (displayImage) {
        return (
            <div className="relative flex h-48 w-full max-w-[200px] items-center justify-center overflow-hidden rounded-md border bg-muted/30">
                <Image
                    src={displayImage}
                    alt="Uploaded image"
                    fill
                    className="object-contain"
                />
                {isUploading && (
                    <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                )}
                <Button
                    variant="destructive"
                    size="icon"
                    className="absolute top-2 right-2 h-6 w-6 rounded-full"
                    onClick={handleRemove}
                    type="button"
                    disabled={isUploading}
                >
                    <X className="h-4 w-4" />
                </Button>
            </div>
        )
    }

    return (
        <div className="grid w-full grid-cols-2 items-stretch gap-2.5">
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
            />
            <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="flex h-full min-h-[140px] w-full min-w-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-md border border-dashed bg-muted/10 px-2 py-3 text-center transition-colors hover:bg-muted/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
                {isUploading ? (
                    <>
                        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted-foreground" />
                        <span className="text-xs leading-tight text-muted-foreground">Uploading...</span>
                    </>
                ) : (
                    <>
                        <Upload className="h-5 w-5 shrink-0 text-muted-foreground" />
                        <span className="text-sm font-medium leading-tight">Choose File</span>
                        <span className="text-[11px] leading-tight text-muted-foreground">Image · max 4MB</span>
                    </>
                )}
            </button>

            <Dialog open={isCameraOpen} onOpenChange={(open) => {
                setIsCameraOpen(open);
                if (open) startCamera();
                else stopCamera();
            }}>
                <DialogTrigger asChild>
                    <Button
                        variant="outline"
                        type="button"
                        className="flex h-full min-h-[140px] w-full min-w-0 flex-col items-center justify-center gap-1.5 overflow-hidden whitespace-normal rounded-md border-dashed bg-muted/10 px-2 py-3 hover:bg-muted/20"
                    >
                        <Camera className="h-5 w-5 shrink-0 text-muted-foreground" />
                        <span className="text-sm font-medium leading-tight">Capture</span>
                        <span className="text-[11px] font-normal leading-tight text-muted-foreground">Use camera</span>
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Take Photo</DialogTitle>
                    </DialogHeader>
                    <div className="relative aspect-video bg-muted rounded-md overflow-hidden">
                        <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                        <canvas ref={canvasRef} className="hidden" />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsCameraOpen(false)}>Cancel</Button>
                        <Button onClick={captureImage}>Capture & Upload</Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
