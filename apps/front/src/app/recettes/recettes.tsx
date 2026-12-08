import '@styles/recette-article.scss';
import { Item } from '@components/item/item';
import { ItemBase, RecetteTags } from '@shared-interfaces/items';
import { Autocomplete, Chip, Fab, TextField } from '@mui/material';
import { AddRounded } from '@mui/icons-material';
import { Link, useLocation } from 'react-router-dom';
import React, { useEffect, useRef, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { Loader } from '@components/loaders/loader/loader';
import { DataError } from '@components/data-error/data-error';
import MapleNoResults from '/maple-no-results.png';
import { configAxios, useCatalogRefresh } from '@shared/hooks/axios.config';
import { sortItemsByLabel } from '@shared/utils/sort.utils';

export const Recettes = (): React.JSX.Element => {
  const [{ data, error, loading }, refetchRecettes] = configAxios({
    url: 'recettes',
    method: 'GET',
  });
  useCatalogRefresh(refetchRecettes);
  const [recettes, setRecettes] = useState<ItemBase[]>([]);
  const [filteredRecettes, setFilteredRecettes] = useState<ItemBase[]>([]);
  const activeFilter = useRef<(items: ItemBase[]) => ItemBase[]>(items => items);
  // @ts-ignore
  const recettesTags = Object.values(RecetteTags);
  const location = useLocation();

  useEffect(() => {
    const sorted = sortItemsByLabel(data) ?? [];
    setRecettes(sorted);
    setFilteredRecettes(activeFilter.current(sorted));

    if (location.state?.itemLabel) {
      setTimeout(() => {
        (document.getElementById(location.state.itemLabel) as HTMLElement)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 250);
    }
  }, [data, loading, error, location]);

  const handleSearch = useDebouncedCallback((value: string) => {
    const search = value.toLowerCase();
    activeFilter.current = items => items.filter(item => item.label.toLowerCase().includes(search));
    setFilteredRecettes(activeFilter.current(recettes));
  }, 200);

  const handleTags = (e: object, tags: RecetteTags[]) => {
    activeFilter.current = items => tags.length
      ? items.flatMap(item => tags.filter(tag => item.tags.includes(tag)).map(() => item))
      : items;
    setFilteredRecettes(activeFilter.current(recettes));
  };

  return (
    <div className='Recettes'>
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
          options={recettesTags}
          filterSelectedOptions={true}
          renderTags={(tags: readonly RecetteTags[], getTagProps) => {
            return tags.map((option: RecetteTags, index: number) => (
              <Chip variant='outlined' label={option} {...getTagProps({ index })} />
            ));
          }}
          onChange={(e: object, tags: RecetteTags[]) => handleTags(e, tags)}
          renderInput={params => <TextField {...params} variant='outlined' label='Tags' />}
        />
      </div>

      {loading && <Loader />}
      {error && <DataError />}

      <div className='listing'>
        {filteredRecettes?.map((recette, i) => <Item key={i} item={recette} itemRemoved={() => refetchRecettes()} />)}
        {filteredRecettes?.length === 0 && !loading && !error && (
          <div className='no-results'>
            <img src={MapleNoResults} alt='Aucun résultats' />
          </div>
        )}
      </div>

      <Fab
        className='add'
        color='secondary'
        size='small'
        aria-label='add new recette'
        component={Link}
        to='/recette/new'
      >
        <AddRounded />
      </Fab>
    </div>
  );
};
