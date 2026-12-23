// swift-tools-version:5.9
// Mac app helpers: the notch (ADR 0039), which only draws the notch, and the system sound of
// meetings. Both talk to the app over stdin/stdout.
import Foundation
import PackageDescription

// broto-som is a standalone executable: its Info.plist (the system audio permission phrase)
// goes inside the binary
let plistDoSom = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
  .appendingPathComponent("Sources/broto-som/Info.plist").path

let package = Package(
  name: "broto-notch",
  platforms: [.macOS(.v12)],
  products: [
    .executable(name: "broto-notch", targets: ["broto-notch"]),
    .executable(name: "broto-som", targets: ["broto-som"]),
  ],
  targets: [
    // The bridge protocol and the helper state, without AppKit: testable without a screen.
    .target(name: "NotchPonte"),
    // Where the notch sits on each screen, just math, without AppKit: testable without a screen.
    .target(name: "NotchTela"),
    .executableTarget(name: "broto-notch", dependencies: ["NotchPonte", "NotchTela"]),
    // The system sound rules (when to redo, headphones or not, the bridge), without CoreAudio.
    .target(name: "SomPonte"),
    .executableTarget(
      name: "broto-som",
      dependencies: ["SomPonte"],
      exclude: ["Info.plist"],
      linkerSettings: [
        .unsafeFlags(["-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plistDoSom])
      ]),
    .testTarget(name: "NotchPonteTests", dependencies: ["NotchPonte"]),
    .testTarget(name: "SomPonteTests", dependencies: ["SomPonte"]),
    .testTarget(name: "NotchTelaTests", dependencies: ["NotchTela"]),
  ]
)
