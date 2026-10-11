import { IsArray, IsUUID } from 'class-validator'

export class UpdateUserRolesDto {
  /** Liste des IDs de rôles (modules) à attribuer — remplace l’existant (vide = aucun module). */
  @IsArray()
  @IsUUID('4', { each: true })
  roleIds!: string[]
}
