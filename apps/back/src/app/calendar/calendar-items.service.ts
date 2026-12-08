import { Injectable, NotFoundException } from '@nestjs/common';
import { ItemType } from '@shared-interfaces/items';
import { Transaction } from 'firebase-admin/firestore';
import { CalendarDocument, CalendarItem, DayDocument } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { RecetteArticleService } from '../recette-article/recette-article.service';

@Injectable()
export class CalendarItemsService {
  constructor(
    private readonly store: FirestoreStore,
    private readonly recipeArticles: RecetteArticleService,
  ) {}

  async reference(id: number, type: ItemType, tx: Transaction): Promise<Pick<CalendarDocument, 'articleId' | 'recetteId'>> {
    const itemId = Number(id);
    if (type === ItemType.RECETTE) {
      if (!await this.store.get('recettes', itemId, tx)) throw new NotFoundException('Recette introuvable');
      return { recetteId: itemId, articleId: null };
    }
    if (!await this.store.get('articles', itemId, tx)) throw new NotFoundException('Article introuvable');
    return { articleId: itemId, recetteId: null };
  }

  async project(entries: (CalendarDocument | DayDocument)[]): Promise<CalendarItem[]> {
    const articleIds = entries.flatMap(entry => entry.articleId == null ? [] : [entry.articleId]);
    const recipeIds = entries.flatMap(entry => entry.recetteId == null ? [] : [entry.recetteId]);
    const [articles, recipes] = await Promise.all([
      this.store.getMany('articles', articleIds),
      this.store.getMany('recettes', recipeIds),
    ]);
    const recipeViews = await this.recipeArticles.withIngredients([...recipes.values()], 'calendar');
    const byRecipe = new Map(recipeViews.map(recipe => [recipe.id, recipe]));
    const recipeEntries: CalendarItem[] = [];
    const articleEntries: CalendarItem[] = [];

    for (const entry of entries.sort((a, b) => a.id - b.id)) {
      const keys = { tableIdentifier: entry.id, ...('slug' in entry && { slug: entry.slug }) };
      const recipe = entry.recetteId == null ? undefined : byRecipe.get(entry.recetteId);
      const article = entry.articleId == null ? undefined : articles.get(entry.articleId);

      if (recipe) recipeEntries.push({ ...keys, ...recipe });
      if (article) {
        const { id, label, description, url, tags, itemType, flag } = article;
        articleEntries.push({ ...keys, id, label, description, url, tags, itemType, ...(!('slug' in entry) && { flag }) });
      }
    }

    return recipeEntries.concat(articleEntries);
  }
}
