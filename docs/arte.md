# Silhuetas do painel

As árvores e os bichos de `web/arte.js` vêm da Open Clip Art Library, pelo pacote `openclipart-svg` 2.0-1ubuntu1 do Ubuntu. O arquivo de copyright do pacote declara a coleção em domínio público (Public Domain Dedication). Alguns dos SVGs não repetem a licença nos próprios metadados.

Cada desenho foi vetorizado de novo em uma silhueta só, com potrace, e guardado como `[largura, altura, caminho]`. Os nomes das espécies são nossos, pela aparência.

| Autor na biblioteca | Desenhos | Nome em `arte.js` |
| --- | --- | --- |
| Chrisdesign | Tree silhouettes 1 a 7 | `cedro`, `carvalho`, `abeto`, `olmo`, `figueira`, `pinheiro`, `cipreste` |
| Chrisdesign | Hummingbird | `beija` |
| Johnny Automatic | barren tree, bare tree, oak leaf, acorn | `seca`, `rala`, `folha`, `bolota`, `bolotad` |
| Johnny Automatic | ant, snail 2, big mushroom, honey bee, dove | `formiga`, `caracol`, `cogumelo`, `abelha`, `pomba` |
| Peileppe | crow standing, flying up, flying down | `corvo`, `sobe`, `desce` |
| Liftarn | Owl in tree | `coruja` |
| n_kamil | Leafs | `folhas` |
| tom | spiders web | `teia` |
| yves_guillou | spider | `aranha` |
| szquirrel | squirrel sejant erect | `esquilo` |
| lemmling | Abstract butterfly 1 | `borboleta` |

Galhos, troncos, tocos, brotos e a linha que separa as fileiras são gerados em `web/ui.js` (`MADEIRA`), sempre iguais para o mesmo nome.

O sentido de cada silhueta aparece em `/componentes.html`, no próprio painel.
