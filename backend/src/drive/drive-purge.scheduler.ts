import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { IdeaDumpService } from '../idea-dump/idea-dump.service'

import { DriveService } from './drive.service'

@Injectable()
export class DrivePurgeScheduler {
  private readonly logger = new Logger(DrivePurgeScheduler.name)

  constructor(
    private readonly drive: DriveService,
    private readonly ideaDump: IdeaDumpService,
  ) {}

  /** Purge quotidienne des éléments de corbeille expirés (S3 + base). */
  @Cron('0 3 * * *')
  async purgeExpiredWorkspaceTrash() {
    try {
      const drive = await this.drive.purgeExpiredTrash()
      if (drive.filesPurged > 0 || drive.foldersPurged > 0) {
        this.logger.log(
          `[Drive] Purge corbeille : ${drive.filesPurged} fichier(s), ${drive.foldersPurged} dossier(s)`,
        )
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error(`[Drive] Échec purge corbeille : ${msg}`)
    }

    try {
      const notes = await this.ideaDump.purgeExpiredTrash()
      if (notes.notesPurged > 0 || notes.foldersPurged > 0) {
        this.logger.log(
          `[Notes] Purge corbeille : ${notes.notesPurged} note(s), ${notes.foldersPurged} dossier(s)`,
        )
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error(`[Notes] Échec purge corbeille : ${msg}`)
    }
  }
}
