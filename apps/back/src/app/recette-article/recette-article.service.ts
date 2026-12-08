import { BadRequestException, Injectable } from '@nestjs/common';
import { Transaction } from 'firebase-admin/firestore';
import { RecetteArticleDocument, RecetteDocument, RecetteView } from '../firestore/firestore.documents';
import { FirestoreStore } from '../firestore/firestore.store';
import { ArticlesListDto } from '../recettes/recettes.dto';

@Injectable()
export class RecetteArticleService {
  constructor(private readonly store: FirestoreStore) {}

  async withIngredients(recipes: RecetteDocument[], view: 'catalog' | 'calendar'): Promise<RecetteView[]> {
    const ids = recipes.map(recipe => recipe.id);
    const queries: Promise<RecetteArticleDocument[]>[] = [];
    for (let start = 0; start < ids.length; start += 10) {
      queries.push(this.store.find('recetteArticle', 'recetteId', 'in', ids.slice(start, start + 10)));
    }
    const [results, order] = await Promise.all([Promise.all(queries), this.store.getMany('_recipeOrder', ids)]);
    const links = results.flat().sort((a, b) => a.id - b.id);
    const articles = await this.store.getMany('articles', links.map(link => link.articleId));
    const byRecipe = new Map<number, RecetteArticleDocument[]>();
    for (const link of links) {
      const group = byRecipe.get(link.recetteId) ?? [];
      group.push(link);
      byRecipe.set(link.recetteId, group);
    }

    return recipes.map(recipe => {
      const group = byRecipe.get(recipe.id) ?? [];
      const captured = order.get(recipe.id)?.[view];
      if (captured) {
        const positions = new Map(captured.map((id, index) => [id, index]));
        group.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity) || a.id - b.id);
      }
      const articlesList = group.flatMap(link => {
        const article = articles.get(link.articleId);
        if (!article) return [];
        const { id, url, label } = article;
        return [{ id, url, label, quantity: link.quantity }];
      });
      return { ...recipe, articlesList };
    });
  }

  async checkIngredients(input: ArticlesListDto[], tx: Transaction): Promise<void> {
    const ids = input.map(article => Number(article.id));
    const articles = await this.store.getMany('articles', ids, tx);
    if (ids.some(id => !articles.has(id))) throw new BadRequestException('Article introuvable dans les ingrédients');
  }

  async describeReferences(articleId: number, tx: Transaction): Promise<string | undefined> {
    const links = await this.store.find('recetteArticle', 'articleId', '==', articleId, tx);
    const recipes = await this.store.getMany('recettes', links.map(link => link.recetteId), tx);
    const labels = links.sort((a, b) => a.id - b.id).flatMap(link => {
      const recipe = recipes.get(link.recetteId);
      return recipe ? [recipe.label] : [];
    });
    if (!labels.length) return undefined;
    if (labels.length === 1) return `la recette ${labels[0]}`;
    if (labels.length === 2) return `les recettes ${labels.join(', ')}`;
    const others = labels.length - 2;
    return `les recettes ${labels.slice(0, 2).join(', ')} et ${others} autre recette${others === 1 ? '' : 's'}`;
  }
}
