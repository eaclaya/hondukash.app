import type { ForgeConfig } from '@electron-forge/shared-types'
import { MakerDMG } from '@electron-forge/maker-dmg'
import { MakerSquirrel } from '@electron-forge/maker-squirrel'
import { MakerDeb } from '@electron-forge/maker-deb'

const config: ForgeConfig = {
  packagerConfig: {
    name: 'HonduKash',
    executableName: 'hondukash',
    icon: './assets/icon',
    asar: true,
  },
  makers: [
    new MakerDMG({ format: 'ULFO' }),
    new MakerSquirrel({ name: 'HonduKash' }),
    new MakerDeb({ options: { name: 'hondukash', productName: 'HonduKash' } }),
  ],
}

export default config
