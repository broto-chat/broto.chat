import Foundation
import XCTest

@testable import NotchPonte

final class ArquivosTests: XCTestCase {
  let pasta = URL(fileURLWithPath: "/opt/app/notch-web")

  private func arquivo(_ endereco: String) -> String? {
    arquivoDaPagina(URL(string: endereco)!, pasta: pasta)?.path
  }

  func testServesOnlyThePageFolder() {
    XCTAssertEqual(arquivo(enderecoDaPagina), "/opt/app/notch-web/notch.html")
    XCTAssertEqual(arquivo("broto-notch://pagina/chapeus/bruxa.malha"), "/opt/app/notch-web/chapeus/bruxa.malha")
    XCTAssertNil(arquivo("broto-notch://pagina/chapeu3d.js"))
    XCTAssertNil(arquivo("broto-notch://pagina/../segredo"))
    XCTAssertNil(arquivo("broto-notch://pagina/%2e%2e%2fsegredo"))
    XCTAssertNil(arquivo("broto-notch://pagina/"))
    XCTAssertNil(arquivo("broto-notch://outra/notch.html"))
    XCTAssertNil(arquivo("file:///opt/app/notch-web/notch.html"))
  }
}
