// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { centerOf, originOf, returnFocusToHero } from './completionEffects'

afterEach(() => { document.body.innerHTML = '' })

const rect = { left: 10, top: 20, width: 40, height: 60 }

describe('completionEffects', () => {
  it('centerOf는 사각형 가운데, 없으면 null이다', () => {
    expect(centerOf(rect)).toEqual({ x: 30, y: 50 })
    expect(centerOf(undefined)).toBeNull()
  })

  it('originOf는 누른 칸의 가운데를 쓰고(키보드 click은 clientX/Y가 0), 칸이 없으면 포인터 좌표다', () => {
    expect(originOf({ currentTarget: { getBoundingClientRect: () => rect }, clientX: 0, clientY: 0 })).toEqual({ x: 30, y: 50 })
    expect(originOf({ currentTarget: null, clientX: 5, clientY: 6 })).toEqual({ x: 5, y: 6 })
    expect(originOf(undefined)).toBeNull()
  })

  it('returnFocusToHero: 포커스가 body면 체크로, 체크가 꺼졌으면 제목으로 보낸다', () => {
    document.body.innerHTML = '<div id="hero"><p tabindex="-1">제목</p><button type="button">체크</button></div>'
    const hero = document.getElementById('hero')
    returnFocusToHero(hero)
    expect(document.activeElement).toBe(hero.querySelector('button'))

    hero.querySelector('button').blur()
    hero.querySelector('button').disabled = true
    returnFocusToHero(hero)
    expect(document.activeElement).toBe(hero.querySelector('p'))
  })

  it('returnFocusToHero: 사용자가 히어로 밖으로 옮긴 포커스는 두고, 히어로가 없으면 아무것도 안 한다', () => {
    document.body.innerHTML = '<div id="hero"><button type="button">체크</button></div><button id="out" type="button">밖</button>'
    const out = document.getElementById('out')
    out.focus()
    returnFocusToHero(document.getElementById('hero'))
    expect(document.activeElement).toBe(out)
    expect(() => returnFocusToHero(null)).not.toThrow()
  })
})
