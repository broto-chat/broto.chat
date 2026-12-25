import { extname } from 'node:path'
import { fileDelivery, filesOf, IMAGE_TYPES, obj, readableSize, str, type Tool, text } from './common'

export const FILES_ORDER = 1

export const filesTools: Tool[] = [
  {
    nome: 'listar_arquivos',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao: 'Lists the files in a folder on your computer (your working folder).',
    parametros: obj({ pasta: str('subfolder, optional') }),
    risco: () => 'low',
    titulo: (a, t) =>
      a.pasta ? t('titulo.arquivo.listar', { pasta: text(a.pasta) }) : t('titulo.arquivo.listarPasta'),
    async executa(ctx, a) {
      const items = await filesOf(ctx).listar(text(a.pasta, '.'))
      if (!items.length) return '(empty folder)'
      return items.map((i) => (i.pasta ? `${i.nome}/` : i.nome)).join('\n')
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
    risco: () => 'low',
    titulo: (a, t) => t('titulo.arquivo.ver', { caminho: text(a.caminho) }),
    async executa(ctx, a) {
      const path = text(a.caminho)
      const type = IMAGE_TYPES[extname(path).toLowerCase()]
      if (!type) throw new Error('only PNG, JPEG, WebP or GIF')
      const data = await filesOf(ctx).ler(path)
      if (data.length > 5 * 1024 * 1024) throw new Error('image larger than 5 MB')
      return {
        texto: `Image ${path} (${readableSize(data.length)}).`,
        imagem: data.toString('base64'),
        imagemTipo: type,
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
    risco: () => 'low',
    titulo: (a, t) => t('titulo.arquivo.escrever', { caminho: text(a.caminho) }),
    async executa(ctx, a) {
      await filesOf(ctx).escrever(text(a.caminho), Buffer.from(text(a.conteudo), 'utf8'))
      return `Wrote ${text(a.caminho)} (${text(a.conteudo).length} characters).`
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
    risco: () => 'low',
    titulo: (a, t) => t('titulo.entregar', { nome: text(a.titulo, text(a.caminho)) }),
    async executa(ctx, a) {
      const e = await fileDelivery(ctx, text(a.caminho), text(a.titulo, text(a.caminho)))
      return `Delivery created: ${e.titulo}.`
    },
  },
]
