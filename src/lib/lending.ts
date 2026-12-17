export const BORROW_STATUS_LABELS: Record<string, string> = {
    pending: "Pending approval",
    counter_offered: "Counter offer sent",
    accepted: "Accepted — arrange pickup",
    active: "Borrowed",
    return_pending: "Return in progress",
    completed: "Completed",
    disputed: "Disputed",
    declined: "Declined",
    cancelled: "Cancelled",
}

export type StatusBadgeVariant = "default" | "secondary" | "outline" | "destructive"

export const BORROW_STATUS_VARIANTS: Record<string, StatusBadgeVariant> = {
    pending: "default",
    counter_offered: "secondary",
    accepted: "default",
    active: "default",
    return_pending: "secondary",
    completed: "outline",
    disputed: "destructive",
    declined: "destructive",
    cancelled: "outline",
}

export function borrowStatusLabel(status: string | null | undefined): string {
    if (!status) return "Unknown"
    return BORROW_STATUS_LABELS[status] ?? status.replace(/_/g, " ")
}

export function borrowStatusVariant(status: string | null | undefined): StatusBadgeVariant {
    if (!status) return "outline"
    return BORROW_STATUS_VARIANTS[status] ?? "outline"
}

export const EXCHANGE_METHOD_LABELS: Record<string, string> = {
    meetup: "In-person meetup",
    mail: "Mail / delivery",
    drop_off: "Drop off",
}

export const URGENCY_LABELS: Record<string, string> = {
    casual: "No rush",
    soon: "Within a week",
    urgent: "ASAP",
}

export function formatDays(days: number | null | undefined): string {
    if (!days) return "-"
    if (days === 7) return "1 week"
    if (days === 14) return "2 weeks"
    if (days === 30) return "1 month"
    return `${days} days`
}
