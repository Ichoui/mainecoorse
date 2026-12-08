import { Module } from '@nestjs/common';
import { RecetteArticleService } from './recette-article.service';

@Module({
  exports: [RecetteArticleService],
  providers: [RecetteArticleService],
})
export class RecetteArticleModule {}
