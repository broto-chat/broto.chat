import './install'
import './appComputer'
import '../main'
import { go } from '../client/route'

if (location.hash.startsWith('#/convite/')) go(location.hash.slice(1))
