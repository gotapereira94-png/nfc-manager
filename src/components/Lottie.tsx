import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

// Animações da marca (recoloridas com a paleta STARTAP), em public/lottie.
// Origem: LottieFiles, licença Lottie Simple (uso comercial livre).
export type LottieName = 'login' | 'sales' | 'stock' | 'nfc-tap' | 'nfc-ok'

const cache = new Map<LottieName, Promise<object>>()
function loadData(name: LottieName) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`${import.meta.env.BASE_URL}lottie/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`lottie ${name}: ${r.status}`)
      return r.json()
    }))
  }
  return cache.get(name)!
}

/** Animação Lottie carregada sob demanda (o player só baixa quando aparece na tela). */
export function Lottie({ name, className, loop = true, label }: { name: LottieName; className?: string; loop?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let anim: { destroy(): void; goToAndStop(v: number, isFrame?: boolean): void; totalFrames: number } | null = null
    let cancelled = false
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    Promise.all([import('lottie-web/build/player/lottie_light'), loadData(name)])
      .then(([mod, data]) => {
        if (cancelled) return
        anim = mod.default.loadAnimation({
          container: el,
          renderer: 'svg',
          loop,
          autoplay: !reduce,
          // cópia: o lottie altera o objeto e ele é compartilhado pelo cache
          animationData: structuredClone(data),
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true },
        })
        // Quem prefere menos movimento vê um quadro parado do meio da animação
        if (reduce) anim.goToAndStop(Math.floor(anim.totalFrames / 2), true)
      })
      .catch(() => { /* sem animação, sem problema: é só decoração */ })

    return () => { cancelled = true; anim?.destroy() }
  }, [name, loop])

  return <div ref={ref} className={cn('pointer-events-none select-none', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}
