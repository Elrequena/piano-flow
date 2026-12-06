import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { PlaybackEngine } from '../src/services/playback-engine.ts'

let now = 0
let engine: PlaybackEngine

beforeEach(() => {
  now = 1000
  engine = new PlaybackEngine(() => now)
  engine.load(60)
})

describe('playback engine', () => {
  it('stays still until played', () => {
    now += 5000
    assert.equal(engine.position, 0)
  })

  it('advances with the clock while playing', () => {
    engine.play()
    now += 2500
    assert.equal(engine.position, 2.5)
  })

  it('pauses and continues from the same position', () => {
    engine.play()
    now += 3000
    engine.pause()
    now += 10000
    assert.equal(engine.position, 3)
    engine.play()
    now += 1000
    assert.equal(engine.position, 4)
  })

  it('seeks while paused and while playing', () => {
    engine.seek(30)
    assert.equal(engine.position, 30)
    engine.play()
    now += 1000
    engine.seek(10)
    now += 1000
    assert.equal(engine.position, 11)
  })

  it('skips forward and backward and clamps to the song bounds', () => {
    engine.seek(10)
    engine.skip(5)
    assert.equal(engine.position, 15)
    engine.skip(-100)
    assert.equal(engine.position, 0)
    engine.skip(1000)
    assert.equal(engine.position, 60)
  })

  it('restarts from zero', () => {
    engine.play()
    now += 5000
    engine.restart()
    assert.equal(engine.position, 0)
    assert.equal(engine.state.playing, true)
  })

  it('changes speed without moving the position', () => {
    engine.play()
    now += 2000
    engine.setSpeed(2)
    assert.equal(engine.position, 2)
    now += 1000
    assert.equal(engine.position, 4)
  })

  it('steps speed by a constant increment within limits', () => {
    engine.stepSpeed(1)
    assert.equal(engine.state.speed, 1.1)
    engine.stepSpeed(-1)
    engine.stepSpeed(-1)
    assert.equal(engine.state.speed, 0.9)
    for (let i = 0; i < 100; i++) engine.stepSpeed(1)
    assert.equal(engine.state.speed, 3)
    for (let i = 0; i < 100; i++) engine.stepSpeed(-1)
    assert.equal(engine.state.speed, 0.2)
  })

  it('stops at the end and replays from the start', () => {
    engine.play()
    now += 100_000
    assert.equal(engine.tick(), 60)
    assert.equal(engine.state.playing, false)
    engine.play()
    assert.equal(engine.position, 0)
    assert.equal(engine.state.playing, true)
  })

  it('loops back to the start keeping the overshoot', () => {
    engine.setLoop(true)
    engine.play()
    now += 62_000
    assert.equal(engine.tick(), 2)
    assert.equal(engine.state.playing, true)
    now += 1000
    assert.equal(engine.position, 3)
  })

  it('does not play without a song', () => {
    const empty = new PlaybackEngine(() => now)
    empty.play()
    assert.equal(empty.state.playing, false)
  })

  it('notifies subscribers and allows unsubscribing', () => {
    const states: boolean[] = []
    const unsubscribe = engine.subscribe((state) => states.push(state.playing))
    engine.play()
    engine.pause()
    unsubscribe()
    engine.play()
    assert.deepEqual(states, [true, false])
  })
})

describe('PlaybackEngine lead-in', () => {
  it('starts before the song and restarts there', () => {
    let now = 0
    const engine = new PlaybackEngine(() => now, 2)
    engine.load(10)
    assert.equal(engine.position, -2)
    engine.play()
    now = 3000
    assert.equal(engine.position, 1)
    engine.restart()
    assert.equal(engine.position, -2)
    engine.skip(-100)
    assert.equal(engine.position, -2)
  })
})

describe('PlaybackEngine base rate', () => {
  it('scales the whole speed range', () => {
    let now = 0
    const engine = new PlaybackEngine(() => now, 0, 0.5)
    engine.load(60)
    engine.play()
    now = 4000
    assert.equal(engine.position, 2)
    engine.setSpeed(2)
    now = 6000
    assert.equal(engine.position, 4)
  })
})

describe('PlaybackEngine loop gap', () => {
  it('runs a silent gap after the song before the next lap', () => {
    let now = 0
    const engine = new PlaybackEngine(() => now, 0, 1, 2)
    engine.load(10)
    engine.setLoop(true)
    assert.equal(engine.loopPeriod, 12)
    engine.play()
    now = 11_000
    assert.equal(engine.tick(), 11)
    assert.equal(engine.state.playing, true)
    now = 13_000
    assert.equal(engine.tick(), 1)
    engine.setLoop(false)
    assert.equal(engine.loopPeriod, 0)
  })
})
