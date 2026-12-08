import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ItemType } from '@shared-interfaces/items';
import { RecetteView } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { RecetteArticleService } from '../recette-article/recette-article.service';
import { SettingsService } from '../settings/settings.service';
import { RecettesCreateDto, RecettesUpdateDto } from './recettes.dto';

@Injectable()
export class RecettesService {
  constructor(
    private readonly store: FirestoreStore,
    private readonly recipeArticles: RecetteArticleService,
    private readonly settings: SettingsService,
  ) {}

  async getRecettes(): Promise<RecetteView[]> {
    const settings = await this.settings.generalSettings();
    const recipes = await this.store.find('recettes', 'flag', 'in', this.settings.flags(settings));
    return this.recipeArticles.withIngredients(recipes.sort((a, b) => a.id - b.id), 'catalog');
  }

  async postRecette(input: RecettesCreateDto): Promise<void> {
    const { label, description = null, link = null, complements = null, url = null, tags, flag, approved = null } = input;
    await this.store.catalogTransaction(async tx => {
      await this.recipeArticles.checkIngredients(input.articlesList, tx);
      const [id, firstLink] = await this.store.allocate(tx, [
        { collection: 'recettes', requestedId: input.id ?? undefined },
        { collection: 'recetteArticle', count: input.articlesList.length },
      ]);
      tx.create(this.store.doc('recettes', id), {
        id, label, description, link, complements, url, tags, flag, approved, itemType: ItemType.RECETTE,
        articlesList: input.articlesList.map(article => Number(article.id)),
      });
      input.articlesList.forEach((article, index) => {
        const linkId = firstLink + index;
        tx.create(this.store.doc('recetteArticle', linkId), {
          id: linkId, articleId: Number(article.id), recetteId: id, quantity: article.quantity,
        });
      });
    });
  }

  async putRecette(id: number, input: RecettesUpdateDto): Promise<void> {
    await this.store.catalogTransaction(async tx => {
      if (!await this.store.get('recettes', id, tx)) throw new NotFoundException("Impossible d'éditer la recette");
      const recipeId = Number(id);
      const [existing] = await Promise.all([
        this.store.find('recetteArticle', 'recetteId', '==', recipeId, tx),
        this.recipeArticles.checkIngredients(input.articlesList, tx),
      ]);
      const ingredients = new Map(input.articlesList.map(article => [Number(article.id), article]));
      const existingIds = new Set(existing.map(article => article.articleId));
      const added = [...ingredients.entries()].filter(([articleId]) => !existingIds.has(articleId));
      const [firstLink] = await this.store.allocate(tx, [{ collection: 'recetteArticle', count: added.length }]);
      const order: number[] = [];

      for (const relation of existing.sort((a, b) => a.id - b.id)) {
        const reference = this.store.doc('recetteArticle', relation.id);
        const article = ingredients.get(relation.articleId);
        if (article) {
          tx.update(reference, { quantity: article.quantity });
          order.push(relation.id);
        } else {
          tx.delete(reference);
        }
      }

      added.forEach(([articleId, article], index) => {
        const linkId = firstLink + index;
        tx.create(this.store.doc('recetteArticle', linkId), {
          id: linkId, articleId, recetteId: recipeId, quantity: article.quantity,
        });
        order.push(linkId);
      });

      const { label, description, link, complements, url, tags, flag, approved, itemType } = input;
      tx.update(this.store.doc('recettes', id), {
        label, description, link, complements, url, tags, flag, approved, itemType, articlesList: order,
      });
      tx.delete(this.store.doc('_recipeOrder', id));
    });
  }

  async removeRecette(id: number): Promise<void> {
    await this.store.catalogTransaction(async tx => {
      if (!await this.store.get('recettes', id, tx)) throw new NotFoundException('Impossible de supprimer la recette');
      const recipeId = Number(id);
      const [divers, days, links] = await Promise.all([
        this.store.find('divers', 'recetteId', '==', recipeId, tx),
        this.store.find('days', 'recetteId', '==', recipeId, tx),
        this.store.find('recetteArticle', 'recetteId', '==', recipeId, tx),
      ]);
      const uses = [divers.length && 'calendrier (divers)', days.length && 'calendrier (jours)'].filter(Boolean);
      if (uses.length) throw new ForbiddenException(`Recette utilisée dans ${uses.join(', ')}`);
      for (const link of links) tx.delete(this.store.doc('recetteArticle', link.id));
      tx.delete(this.store.doc('_recipeOrder', id));
      tx.delete(this.store.doc('recettes', id));
    });
  }
}
