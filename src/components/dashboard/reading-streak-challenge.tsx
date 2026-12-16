import { Flame, Trophy, Calendar, ArrowRight } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { getReadingStreak, getYearlyChallengeProgress } from "@/app/actions/analytics"
import Link from "next/link"

export async function ReadingStreakChallengeCard() {
    const [streak, challenge] = await Promise.all([
        getReadingStreak(),
        getYearlyChallengeProgress(),
    ])

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Reading Streak Card */}
            <Card className="border bg-gradient-to-br from-card to-amber-500/[0.04]">
                <CardContent className="p-5 flex items-center justify-between">
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                Reading Streak
                            </span>
                            {streak.readToday ? (
                                <Badge variant="secondary" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                    Logged Today
                                </Badge>
                            ) : (
                                <Badge variant="outline" className="text-[10px]">
                                    Log today to keep streak
                                </Badge>
                            )}
                        </div>
                        <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-extrabold tracking-tight text-foreground">
                                {streak.currentStreak}
                            </span>
                            <span className="text-sm font-medium text-muted-foreground">
                                {streak.currentStreak === 1 ? "day" : "days"} streak
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Best streak: <span className="font-semibold text-foreground">{streak.longestStreak} days</span> · Total reading days: {streak.totalDaysRead}
                        </p>
                    </div>

                    <div className={`p-4 rounded-2xl ${
                        streak.currentStreak > 0
                            ? "bg-amber-500/15 text-amber-500"
                            : "bg-muted text-muted-foreground"
                    }`}>
                        <Flame className={`h-8 w-8 ${streak.currentStreak > 0 ? "fill-amber-500 animate-pulse" : ""}`} />
                    </div>
                </CardContent>
            </Card>

            {/* Yearly Challenge Card */}
            <Card className="border bg-gradient-to-br from-card to-primary/[0.04]">
                <CardContent className="p-5 flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 bg-primary/10 rounded-lg text-primary">
                                <Trophy className="h-4 w-4" />
                            </div>
                            <span className="text-sm font-semibold tracking-tight">
                                {challenge.year} Reading Challenge
                            </span>
                        </div>
                        <Link
                            href="/dashboard/analytics"
                            className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                        >
                            <span>Details</span>
                            <ArrowRight className="h-3 w-3" />
                        </Link>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-muted-foreground">
                            <span>
                                <strong className="text-foreground font-semibold">{challenge.completed}</strong> of {challenge.goal} books read
                            </span>
                            <span className="font-medium text-primary">{challenge.percent}%</span>
                        </div>
                        <Progress value={challenge.percent} className="h-2" />
                    </div>

                    <p className="text-[11px] text-muted-foreground">
                        {challenge.remaining === 0
                            ? "🎉 Challenge completed! Set a higher goal in Settings."
                            : `${challenge.remaining} more ${challenge.remaining === 1 ? "book" : "books"} to achieve your yearly goal.`}
                    </p>
                </CardContent>
            </Card>
        </div>
    )
}
