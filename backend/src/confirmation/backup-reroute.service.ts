import { Injectable, Optional } from '@nestjs/common'

import { StoreAccessService } from '../common/tenant/store-access.service'
import { PrismaService } from '../prisma/prisma.service'

export type RerouteResolution = {
  /** Assignee final (null = aucun, la règle normale décidera). */
  userId: string | null
  rerouted: boolean
}

/**
 * Reroutage vers les remplaçants (décision Utilisateurs & Équipes, étape 4) :
 * quand le membre visé par une NOUVELLE assignation est absent, on choisit
 * parmi ses remplaçants disponibles (round-robin, via le compteur du journal).
 * Aucun remplaçant disponible → null (repli sur la règle normale).
 * Les commandes déjà en cours ne sont jamais réassignées ici.
 * Chaque reroutage est journalisé (AssignmentRerouteLog).
 */
@Injectable()
export class BackupRerouteService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  private async allowsBoutique(
    tenantId: string,
    userId: string,
    boutiqueId?: string | null,
  ): Promise<boolean> {
    if (!this.stores) return true
    const scope = await this.stores.scopeFor({ tenantId, userId })
    return this.stores.allows(scope, boutiqueId)
  }

  async isAvailable(tenantId: string, userId: string): Promise<boolean> {
    const membership = await this.prisma.membership.findFirst({
      where: { tenantId, userId, disabledAt: null },
      select: { available: true },
    })
    return membership?.available === true
  }

  /** Remplaçants disponibles (et autorisés sur la boutique de la commande), dans l’ordre de déclaration. */
  async availableBackups(
    tenantId: string,
    userId: string,
    boutiqueId?: string | null,
  ): Promise<string[]> {
    const rows = await this.prisma.membershipBackup.findMany({
      where: { tenantId, userId },
      select: { backupUserId: true },
    })
    if (!rows.length) return []
    const memberships = await this.prisma.membership.findMany({
      where: {
        tenantId,
        userId: { in: rows.map((row) => row.backupUserId) },
        disabledAt: null,
        available: true,
      },
      select: { userId: true },
    })
    const available = new Set(memberships.map((row) => row.userId))
    // Tri stable : le round-robin (compteur du journal) reste déterministe.
    const sorted = rows
      .map((row) => row.backupUserId)
      .filter((id) => available.has(id))
      .sort()
    if (!this.stores) return sorted
    const allowed: string[] = []
    for (const candidateId of sorted) {
      if (await this.allowsBoutique(tenantId, candidateId, boutiqueId)) {
        allowed.push(candidateId)
      }
    }
    return allowed
  }

  /**
   * Résout l’assigné final pour une nouvelle assignation destinée à
   * `intendedUserId`. Journalise si un remplaçant prend le relais.
   */
  async resolveAssignee(
    tenantId: string,
    orderId: string | null,
    intendedUserId: string,
    boutiqueId?: string | null,
  ): Promise<RerouteResolution> {
    const intended = await this.prisma.membership.findFirst({
      where: { tenantId, userId: intendedUserId, disabledAt: null },
      select: { available: true, absentAuto: true },
    })
    if (!intended) return { userId: null, rerouted: false }
    if (!(await this.allowsBoutique(tenantId, intendedUserId, boutiqueId))) {
      return { userId: null, rerouted: false }
    }
    if (intended.available) return { userId: intendedUserId, rerouted: false }

    const backups = await this.availableBackups(tenantId, intendedUserId, boutiqueId)
    if (!backups.length) return { userId: null, rerouted: false }

    // Round-robin : le nombre de reroutages déjà journalisés sert de curseur.
    const already = await this.prisma.assignmentRerouteLog.count({
      where: { tenantId, fromUserId: intendedUserId },
    })
    const backupUserId = backups[already % backups.length]!
    await this.prisma.assignmentRerouteLog.create({
      data: {
        tenantId,
        orderId,
        fromUserId: intendedUserId,
        toUserId: backupUserId,
        reason: intended.absentAuto ? 'ABSENT_AUTO' : 'ABSENT_MANUAL',
      },
    })
    return { userId: backupUserId, rerouted: true }
  }
}
