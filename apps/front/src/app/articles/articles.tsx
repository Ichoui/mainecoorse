import '@styles/recette-article.scss';
import { Item } from '@components/item/item';
import { ArticleTags, ItemBase } from '@shared-interfaces/items';
import { Autocomplete, Chip, Fab, TextField } from '@mui/material';
import { AddRounded } from '@mui/icons-material';
import { Link, useLocation } from 'react-router-dom';
import React, { useEffect, useRef, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { DataError } from '@components/data-error/data-error';
import { configAxios, useCatalogRefresh } from '@shared/hooks/axios.config';
import MapleNoResults from '/maple-no-results.png';
import { sortItemsByLabel } from '@shared/utils/sort.utils';
import { Loader } from '@components/loaders/loader/loader';

export const Articles = (): React.JSX.Element => {
  const [{ data, error, loading }, fetchArticles] = configAxios({
    url: 'articles',
    method: 'GET',
  });
  useCatalogRefresh(fetchArticles);
  const [articles, setArticles] = useState<ItemBase[]>([]);
  const [filteredArticles, setFilteredArticles] = useState<ItemBase[]>([]);
  const activeFilter = useRef<(items: ItemBase[]) => ItemBase[]>(items => items);
  const location = useLocation();

  useEffect(() => {
    const sorted = sortItemsByLabel(data) ?? [];
    setArticles(sorted);
    setFilteredArticles(activeFilter.current(sorted));

    if (location.state?.itemLabel) {
      setTimeout(() => {
        (document.getElementById(location.state.itemLabel) as HTMLElement)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 250);
    }
  }, [data, loading, error, location]);

  // @ts-ignore
  const articlesTags = Object.values(ArticleTags);

  const handleSearch = useDebouncedCallback((value: string) => {
    const search = value.toLowerCase();
    activeFilter.current = items => items.filter(item => item.label.toLowerCase().includes(search));
    setFilteredArticles(activeFilter.current(articles));
  }, 200);

  const handleTags = (e: object, tags: ArticleTags[]) => {
    activeFilter.current = items => tags.length
      ? items.flatMap(item => tags.filter(tag => item.tags.includes(tag)).map(() => item))
      : items;
    setFilteredArticles(activeFilter.current(articles));
  };

  return (
    <div className='Articles'>
      <div className='filters'>
        <TextField
          label='Rechercher'
          placeholder='Ca recherche quoi ?'
          variant='outlined'
          onChange={e => handleSearch(e.target.value)}
          size='small'
        />

        <Autocomplete
          multiple
          className='inputs'
          size='small'
          limitTags={2}
          options={articlesTags}
          filterSelectedOptions={true}
          renderTags={(tags: readonly ArticleTags[], getTagProps) => {
            return tags?.map((option: ArticleTags, index: number) => (
              <Chip variant='outlined' label={option} {...getTagProps({ index })} />
            ));
          }}
          onChange={(e: object, tags: ArticleTags[]) => handleTags(e, tags)}
          renderInput={params => <TextField {...params} variant='outlined' label='Tags' />}
        />
      </div>

      {loading && <Loader />}
      {error && <DataError />}

      <div className='listing'>
        {filteredArticles?.map((article, i) => <Item key={i} item={article} itemRemoved={() => fetchArticles()} />)}
        {filteredArticles?.length === 0 && !loading && !error && (
          <div className='no-results'>
            <img src={MapleNoResults} alt='Aucun résultats' />
          </div>
        )}
      </div>
      <Fab
        className='add'
        color='secondary'
        size='small'
        aria-label='add new article'
        component={Link}
        to='/article/new'
      >
        <AddRounded />
      </Fab>
    </div>
  );
};
