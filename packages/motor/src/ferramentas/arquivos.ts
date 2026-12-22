import { extname } from 'node:path'
import {
  arquivosDe,
  entregaDoArquivo,
  type Ferramenta,
  obj,
  str,
  TIPOS_DE_IMAGEM,
  tamanhoLegivel,
  texto,
} from './comum'

export const ORDEM = 1

export const ferramentas: Ferramenta[] = [
  {
    nome: 'listar_arquivos',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao: 'Lists the files in a folder on your computer (your working folder).',
    parametros: obj({ pasta: str('subfolder, optional') }),
    risco: () => 'baixo',
    titulo: (a) => `List ${texto(a.pasta, 'the folder')}`,
    async executa(ctx, a) {
      const itens = await arquivosDe(ctx).listar(texto(a.pasta, '.'))
      if (!itens.length) return '(empty folder)'
      return itens.map((i) => (i.pasta ? `${i.nome}/` : i.nome)).join('\n')
    },
  },
  {
    nome: 'ver_imagem',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao:
      'Looks at an image in your folder (PNG, JPEG, WebP or GIF, up to 5 MB), for example a photo or a screenshot ' +
      'the person attached in recebidos/. You see the image in the result.',
    parametros: obj({ caminho: str('path relative to your folder') }, ['caminho']),
    risco: () => 'baixo',
    titulo: (a) => `View ${texto(a.caminho)}`,
    async executa(ctx, a) {
      const caminho = texto(a.caminho)
      const tipo = TIPOS_DE_IMAGEM[extname(caminho).toLowerCase()]
      if (!tipo) throw new Error('only PNG, JPEG, WebP or GIF')
      const dados = await arquivosDe(ctx).ler(caminho)
      if (dados.length > 5 * 1024 * 1024) throw new Error('image larger than 5 MB')
      return {
        texto: `Image ${caminho} (${tamanhoLegivel(dados.length)}).`,
        imagem: dados.toString('base64'),
        imagemTipo: tipo,
      }
    },
  },
  {
    nome: 'escrever_arquivo',
    grupo: 'arquivos',
    nivel: 'escrever',
    descricao: 'Creates or replaces a text file on your computer.',
    parametros: obj({ caminho: str('path relative to your folder'), conteudo: str('full content') }, [
      'caminho',
      'conteudo',
    ]),
    risco: () => 'baixo',
    titulo: (a) => `Write ${texto(a.caminho)}`,
    async executa(ctx, a) {
      await arquivosDe(ctx).escrever(texto(a.caminho), Buffer.from(texto(a.conteudo), 'utf8'))
      return `Wrote ${texto(a.caminho)} (${texto(a.conteudo).length} characters).`
    },
  },
  {
    nome: 'entregar',
    grupo: 'arquivos',
    nivel: 'escrever',
    descricao:
      'Delivers a file you created: it shows up as a card in the conversation for the person to open. Use it when you finish a document, report or spreadsheet.',
    parametros: obj({ caminho: str('file already written in your folder'), titulo: str('short title') }, [
      'caminho',
      'titulo',
    ]),
    risco: () => 'baixo',
    titulo: (a) => `Deliver ${texto(a.titulo, texto(a.caminho))}`,
    async executa(ctx, a) {
      const e = await entregaDoArquivo(ctx, texto(a.caminho), texto(a.titulo, texto(a.caminho)))
      return `Delivery created: ${e.titulo}.`
    },
  },
]
