# Código-fonte do Stockfish distribuído

O motor Stockfish incluído como Web Worker isolado (`stockfish-19-lite-single.js` e `stockfish-19-lite-single.wasm`) é distribuído sob a **GNU General Public License v3.0 (GPLv3)** (arquivo `GPL-3.0.txt`).

- Versão do pacote npm utilizada: `stockfish@19.0.1`
- Port WebAssembly correspondente: https://github.com/nmrugg/stockfish.js
- Código-fonte upstream do Stockfish: https://github.com/official-stockfish/Stockfish

O Stockfish executa exclusivamente em processo/worker separado, comunicando-se via protocolo UCI por texto, sem acoplamento estático ao código da interface do Chess Review Game.
