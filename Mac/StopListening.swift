// SPDX-License-Identifier: GPL-3.0-only
import Foundation

// The mic button is a toggle. Never press an idle button, even on a retry.
// A pending connection can turn into a live one while cancellation is in flight.
struct StopListening {
  enum Step { case wait, press, confirmed }
  private var acknowledged: Listening.Action?
  private var idleSamples = 0
  private var nextPress = 0
  private var ticks = 0
  private let minimumTicks: Int

  init(starting: Bool) {
    minimumTicks = starting ? 12 : 4
  }

  mutating func check(_ state: Listening.Action?) -> Step {
    ticks += 1
    if state == .start {
      idleSamples += 1
      return idleSamples >= 4 && ticks >= minimumTicks ? .confirmed : .wait
    }
    idleSamples = 0
    guard let state, state != acknowledged, ticks >= nextPress else { return .wait }
    nextPress = ticks + 4
    return .press
  }

  mutating func pressed(_ state: Listening.Action) { acknowledged = state }
}
