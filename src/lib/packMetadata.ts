import type { PackMetadata } from '../../shared/types';

export const emptyMetadata: PackMetadata = {
  author: '',
  createdAt: new Date().toISOString().slice(0, 10),
  language: 'Русский',
  difficulty: 5,
  restriction: '0+',
  tags: [],
  reviewed: false,
};
