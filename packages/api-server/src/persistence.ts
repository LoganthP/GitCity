import { createHash, randomBytes } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-http';
import { jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { CityCustomization } from '@gitcity/shared-types';

export const publishedCitiesTable = pgTable('published_cities', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: text('username').notNull(),
  title: text('title').notNull(),
  themeId: text('theme_id').notNull(),
  customization: jsonb('customization').$type<CityCustomization>().notNull(),
  editTokenHash: text('edit_token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export interface PublishedCityRecord {
  id: string;
  username: string;
  title: string;
  themeId: string;
  customization: CityCustomization;
  createdAt: string;
  updatedAt: string;
}

export interface CityPersistenceStore {
  isEnabled(): boolean;
  ping(): Promise<boolean>;
  create(input: {
    username: string;
    title: string;
    themeId: string;
    customization: CityCustomization;
  }): Promise<{ record: PublishedCityRecord; editToken: string }>;
  getById(id: string): Promise<PublishedCityRecord | null>;
  update(
    id: string,
    editToken: string,
    patch: { title?: string; themeId?: string; customization?: CityCustomization },
  ): Promise<'not_found' | 'unauthorized' | PublishedCityRecord>;
  remove(id: string, editToken: string): Promise<'not_found' | 'unauthorized' | 'deleted'>;
}

function hashEditToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class NeonCityPersistenceStore implements CityPersistenceStore {
  private readonly db;

  constructor(databaseUrl: string) {
    const sql = neon(databaseUrl);
    this.db = drizzle(sql);
  }

  public isEnabled(): boolean {
    return true;
  }

  public async ping(): Promise<boolean> {
    try {
      await this.db.select({ id: publishedCitiesTable.id }).from(publishedCitiesTable).limit(1);
      return true;
    } catch {
      return false;
    }
  }

  public async create(input: {
    username: string;
    title: string;
    themeId: string;
    customization: CityCustomization;
  }): Promise<{ record: PublishedCityRecord; editToken: string }> {
    const editToken = randomBytes(24).toString('hex');
    const editTokenHash = hashEditToken(editToken);

    const rows = await this.db
      .insert(publishedCitiesTable)
      .values({
        username: input.username,
        title: input.title,
        themeId: input.themeId,
        customization: input.customization,
        editTokenHash,
      })
      .returning();

    const row = rows[0]!;
    return {
      record: {
        id: row.id,
        username: row.username,
        title: row.title,
        themeId: row.themeId,
        customization: row.customization,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      editToken,
    };
  }

  public async getById(id: string): Promise<PublishedCityRecord | null> {
    const rows = await this.db
      .select()
      .from(publishedCitiesTable)
      .where(eq(publishedCitiesTable.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      username: row.username,
      title: row.title,
      themeId: row.themeId,
      customization: row.customization,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  public async update(
    id: string,
    editToken: string,
    patch: { title?: string; themeId?: string; customization?: CityCustomization },
  ): Promise<'not_found' | 'unauthorized' | PublishedCityRecord> {
    const existing = await this.db
      .select()
      .from(publishedCitiesTable)
      .where(eq(publishedCitiesTable.id, id))
      .limit(1);

    const row = existing[0];
    if (!row) return 'not_found';
    if (row.editTokenHash !== hashEditToken(editToken)) return 'unauthorized';

    const updatedRows = await this.db
      .update(publishedCitiesTable)
      .set({
        title: patch.title ?? row.title,
        themeId: patch.themeId ?? row.themeId,
        customization: patch.customization ?? row.customization,
        updatedAt: new Date(),
      })
      .where(eq(publishedCitiesTable.id, id))
      .returning();

    const updated = updatedRows[0]!;
    return {
      id: updated.id,
      username: updated.username,
      title: updated.title,
      themeId: updated.themeId,
      customization: updated.customization,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  public async remove(
    id: string,
    editToken: string,
  ): Promise<'not_found' | 'unauthorized' | 'deleted'> {
    const existing = await this.db
      .select({ id: publishedCitiesTable.id, editTokenHash: publishedCitiesTable.editTokenHash })
      .from(publishedCitiesTable)
      .where(eq(publishedCitiesTable.id, id))
      .limit(1);

    const row = existing[0];
    if (!row) return 'not_found';
    if (row.editTokenHash !== hashEditToken(editToken)) return 'unauthorized';

    await this.db.delete(publishedCitiesTable).where(eq(publishedCitiesTable.id, id));
    return 'deleted';
  }
}

export class DisabledPersistenceStore implements CityPersistenceStore {
  public isEnabled(): boolean {
    return false;
  }
  public async ping(): Promise<boolean> {
    return false;
  }
  public async create(): Promise<never> {
    throw new Error('Database persistence is disabled.');
  }
  public async getById(): Promise<null> {
    return null;
  }
  public async update(): Promise<'not_found'> {
    return 'not_found';
  }
  public async remove(): Promise<'not_found'> {
    return 'not_found';
  }
}
