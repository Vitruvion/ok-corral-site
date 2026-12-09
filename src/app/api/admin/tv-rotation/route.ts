import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { isAdmin } from '@/lib/admin/guard'
import { getTvScreensState, saveTvRotationSetting } from '@/lib/admin/tv-rotation-repo'

/**
 * /api/admin/tv-rotation -- the TV board's screen switches
 * (lib/tv-rotation.ts).
 *
 *   GET   -> { setting: {shows, weekly}, posted: {shows, weekly} }
 *   POST  { "shows": boolean, "weekly": boolean } -> the same, read back
 *
 * Admin only, denied by default: isAdmin() here (a door session or no
 * session gets 401 and nothing else), and middleware's role policy keeps
 * the door phone off every /api/admin route that is not its own.
 *
 * A save revalidates /menu-board, so the TV picks it up on its next
 * 5-minute reload -- which, while it is rotating, waits for the next fade
 * to black (BoardRotation). The admin preview is never cached, but is
 * revalidated too.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

const unauthorized = () => NextResponse.json({ error: 'Not authorized.' }, { status: 401, headers: NO_STORE })

const Body = z.object({ shows: z.boolean(), weekly: z.boolean() }).strict()

export async function GET() {
  if (!isAdmin()) return unauthorized()
  try {
    return NextResponse.json(await getTvScreensState(), { headers: NO_STORE })
  } catch (err: any) {
    console.error('[/api/admin/tv-rotation GET]', err)
    return NextResponse.json({ error: err?.message || 'Could not load the TV switches.' }, { status: 500, headers: NO_STORE })
  }
}

export async function POST(req: Request) {
  if (!isAdmin()) return unauthorized()
  let body: z.infer<typeof Body>
  try {
    const parsed = Body.safeParse(await req.json())
    if (!parsed.success) throw new Error()
    body = parsed.data
  } catch {
    return NextResponse.json({ error: 'Expected {"shows": true|false, "weekly": true|false}.' }, { status: 400, headers: NO_STORE })
  }
  try {
    await saveTvRotationSetting(body)
    revalidatePath('/menu-board')
    revalidatePath('/admin/menu/preview')
    // Read back, so the switches show what landed rather than what was sent.
    return NextResponse.json(await getTvScreensState(), { headers: NO_STORE })
  } catch (err: any) {
    console.error('[/api/admin/tv-rotation POST]', err)
    return NextResponse.json({ error: err?.message || 'Could not save the TV switches.' }, { status: 500, headers: NO_STORE })
  }
}
