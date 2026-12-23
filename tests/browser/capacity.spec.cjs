const { expect, test } = require('@playwright/test')
const { io } = require('socket.io-client')

const baseURL = `http://127.0.0.1:${process.env.POKER_TEST_PORT || '3103'}`
const outputDir = '.test-data/playwright-results'

async function createBot(index) {
  const socket = io(baseURL, { transports: ['websocket'], reconnection: false })
  const bot = { socket, id: '', acted: '' }
  await new Promise((resolve, reject) => {
    socket.on('connect_error', reject)
    socket.on('connect', () => socket.emit('player:login', { name: `玩家${String(index + 2).padStart(2, '0')}` }, (response) => {
      if (!response.ok || !response.playerId) { reject(new Error(response.error)); return }
      bot.id = response.playerId
      resolve()
    }))
  })
  socket.on('game:state', (state) => {
    if (!bot.id || state.hand.currentTurn !== bot.id || !state.legal?.available) return
    const key = `${state.hand.number}-${state.phase}-${state.hand.currentTurn}`
    if (bot.acted === key) return
    bot.acted = key
    const type = state.hand.number >= 2 ? 'fold' : state.legal.callAmount ? 'call' : 'check'
    socket.emit('player:action', { type })
  })
  return bot
}

function collectErrors(page, errors) {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`) })
}

test('15-seat table, mobile controls, saved audio and winner choreography', async ({ browser }) => {
  test.setTimeout(90000)
  const bots = []
  const errors = []
  const host = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const player = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const projector = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  ;[host, player, projector].forEach((page) => collectErrors(page, errors))
  await player.addInitScript(() => {
    const probe = window.__audioProbe = { contexts: [], oscillators: 0 }
    const OriginalAudioContext = window.AudioContext
    if (!OriginalAudioContext) return
    window.AudioContext = class extends OriginalAudioContext {
      constructor(...args) {
        super(...args)
        probe.contexts.push(this)
      }
      createOscillator() {
        probe.oscillators += 1
        return super.createOscillator()
      }
    }
  })
  try {
    for (let index = 0; index < 14; index += 1) bots.push(await createBot(index))

    await host.goto('/host')
    await host.getByRole('textbox', { name: '主机管理码' }).fill('246810')
    await host.getByRole('button', { name: '进入控制台' }).click()
    await expect(host.locator('.host-stat').first()).toContainText('14 / 15')

    await player.goto('/')
    await player.getByRole('textbox', { name: '你的昵称' }).fill('玩家01')
    await player.getByRole('button', { name: '进入牌桌' }).click()
    await expect(player.locator('.self-name')).toContainText('玩家01')
    await expect(host.locator('.host-stat').first()).toContainText('15 / 15')
    await host.getByRole('button', { name: '开始牌局' }).click()

    await projector.goto('/projector')
    await expect(projector.locator('.seat')).toHaveCount(15)
    await expect(projector.locator('.seat-ring')).toHaveClass(/is-crowded/)
    await expect(projector.locator('.projector-table-meta')).toContainText('15 位在线')
    await expect(projector.locator('.projector-join')).not.toHaveAttribute('open', '')
    await expect(projector.locator('.projector-join img')).toBeHidden()

    const seatOverlaps = await projector.locator('.seat').evaluateAll((seats) => {
      const boxes = seats.map((seat, index) => ({ index, rect: seat.getBoundingClientRect() }))
      const overlaps = []
      for (let left = 0; left < boxes.length; left += 1) {
        for (let right = left + 1; right < boxes.length; right += 1) {
          const a = boxes[left].rect
          const b = boxes[right].rect
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${left}:${right}`)
        }
      }
      return overlaps
    })
    expect(seatOverlaps).toEqual([])

    const tagOverlaps = await projector.locator('.seat').evaluateAll((seats) => {
      const overlaps = []
      const boxes = seats.map((seat) => seat.getBoundingClientRect())
      seats.forEach((seat, seatIndex) => {
        seat.querySelectorAll('.seat-bet, .seat-action.all-in').forEach((tag) => {
          const rect = tag.getBoundingClientRect()
          boxes.forEach((other, otherIndex) => {
            if (seatIndex === otherIndex) return
            if (Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1
              && Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1) overlaps.push(`${seatIndex}:${otherIndex}`)
          })
        })
      })
      return overlaps
    })
    expect(tagOverlaps).toEqual([])
    expect((await projector.locator('.table-stage').boundingBox())?.height).toBeGreaterThan(600)
    expect((await projector.locator('.projector-footer').boundingBox())?.height).toBeLessThanOrEqual(56)
    await projector.waitForTimeout(900)
    await projector.screenshot({ path: `${outputDir}/projector-15.png`, fullPage: true })

    await projector.locator('.projector-join summary').click()
    await expect(projector.locator('.projector-join img')).toBeVisible()
    await projector.locator('.projector-join summary').click()
    await expect(projector.locator('.projector-join img')).toBeHidden()

    const call = player.locator('.call-button')
    await expect(call).toBeVisible()
    await call.click()
    await expect(player.locator('.community-cards .card-dealt')).toHaveCount(3)
    await player.waitForTimeout(650)
    expect(await player.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(player.locator('.seat')).toHaveCount(14)
    const scrolled = await player.locator('.seat-ring').evaluate((ring) => {
      ring.scrollLeft = ring.scrollWidth
      return ring.scrollLeft > 0 && ring.scrollWidth > ring.clientWidth
    })
    expect(scrolled).toBe(true)
    await player.screenshot({ path: `${outputDir}/player-15-mobile.png`, fullPage: true })

    await player.getByRole('button', { name: '银行' }).click()
    const closeBank = player.getByRole('button', { name: '关闭弹窗' })
    await expect(closeBank).toBeFocused()
    await player.waitForTimeout(1200)
    await expect(closeBank).toBeFocused()
    await player.keyboard.press('Escape')
    await expect(player.getByRole('button', { name: '银行' })).toBeFocused()
    await player.getByRole('button', { name: '玩法' }).click()
    await expect(player.getByRole('dialog')).toContainText('牌型教程')
    await player.getByRole('button', { name: '关闭弹窗' }).click()

    await host.getByRole('button', { name: '结束本手' }).click()
    await host.getByRole('button', { name: '确认结束并退款' }).click()
    await host.getByRole('button', { name: '开始牌局' }).click()
    await expect(call).toBeVisible({ timeout: 2500 }).catch(() => {})
    if (await call.isVisible()) await call.click()
    await expect(player.locator('.win-celebration')).toBeVisible()
    await expect(projector.locator('.win-celebration')).toBeVisible()
    await player.waitForTimeout(700)
    expect(await player.locator('.win-celebration .poker-chip').count()).toBeGreaterThan(10)
    await expect(player.locator('.win-celebration .poker-chip').first()).toHaveCSS('background-image', /conic-gradient/)
    await player.screenshot({ path: `${outputDir}/player-winner.png`, fullPage: true })
    await projector.screenshot({ path: `${outputDir}/projector-winner.png`, fullPage: true })

    const audioState = await player.evaluate(() => ({
      state: window.__audioProbe.contexts[0]?.state,
      oscillators: window.__audioProbe.oscillators,
    }))
    expect(audioState.state).toBe('running')
    expect(audioState.oscillators).toBeGreaterThan(0)
    await player.getByRole('button', { name: '静音', exact: true }).click()
    await player.locator('.audio-settings summary').click()
    const volume = player.getByRole('slider', { name: '音量', exact: true })
    await volume.focus()
    await volume.press('Home')
    for (let index = 0; index < 7; index += 1) await volume.press('ArrowRight')
    await expect(volume).toHaveValue('0.35')
    await player.getByLabel('背景氛围').uncheck()
    const savedAudio = await player.evaluate(() => JSON.parse(localStorage.getItem('lan-poker-audio-v1')))
    expect(savedAudio).toEqual({ muted: true, volume: 0.35, music: false })
    await player.locator('.audio-settings summary').click()
    const mutedOscillators = await player.evaluate(() => window.__audioProbe.oscillators)
    await host.getByRole('button', { name: '立即开始下一手' }).click()
    await player.waitForTimeout(250)
    expect(await player.evaluate(() => window.__audioProbe.oscillators)).toBe(mutedOscillators)

    await player.reload()
    await expect(player.getByRole('button', { name: '开启声音', exact: true })).toBeVisible()
    await player.locator('.audio-settings summary').click()
    await expect(player.getByRole('slider', { name: '音量', exact: true })).toHaveValue('0.35')
    await expect(player.getByLabel('背景氛围')).not.toBeChecked()
    await player.locator('.audio-settings summary').click()
    await player.getByRole('button', { name: '开启声音', exact: true }).click()
    await expect(player.locator('.audio-controls')).toHaveAttribute('data-audio-ready', 'true')
    expect(await player.evaluate(() => window.__audioProbe.contexts[0]?.state)).toBe('running')
    await expect(call).toBeVisible({ timeout: 1500 }).catch(() => {})
    if (await call.isVisible()) await call.click()
    await expect(player.locator('.win-celebration')).toBeVisible()

    await projector.emulateMedia({ reducedMotion: 'reduce' })
    await projector.reload()
    await expect(projector.locator('.win-celebration')).toBeVisible()
    await expect(projector.locator('.win-celebration')).toBeHidden({ timeout: 4500 })
    expect(errors).toEqual([])
  } finally {
    bots.forEach((bot) => bot.socket.disconnect())
    await Promise.all([host.close(), player.close(), projector.close()])
  }
})
