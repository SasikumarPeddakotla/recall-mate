import { Component, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { Category } from '../../core/database/models/category.model';
import { CategoryService } from '../../core/services/category.service';
import { QuestionService } from '../questions/question.service';

import { QuestionImportService } from '../../core/services/question-import.service';

interface CategoryWithCount {
  category: Category;
  questionCount: number;
}

type SortOption = 'recent' | 'name' | 'questions';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent implements OnInit {
  categories: CategoryWithCount[] = [];

  searchTerm = '';
  sortOption: SortOption = 'recent';

  isLoading = true;

  showCreateDialog = false;
  newCategoryName = '';
  newCategoryDescription = '';
  isCreating = false;
  createError = '';

  activeMenuCategoryId: number | null = null;

  showRenameDialog = false;
  renamingCategoryId: number | null = null;
  renameCategoryName = '';
  renameCategoryDescription = '';
  renameError = '';
  isRenaming = false;

  isImporting = false;
  importError = '';

  showMergeDialog = false;
  selectedMergeCategoryIds: number[] = [];

  constructor(
    private categoryService: CategoryService,
    private questionService: QuestionService,
    private questionImportService: QuestionImportService,
    private router: Router,
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadLibrary();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.activeMenuCategoryId = null;
  }

  async loadLibrary(): Promise<void> {
    this.isLoading = true;

    try {
      const categories = await this.categoryService.getAll();

      this.categories = await Promise.all(
        categories.map(async (category) => ({
          category,
          questionCount: await this.questionService.getCount(category.id!),
        })),
      );
    } catch (error) {
      console.error('Unable to load library:', error);
    } finally {
      this.isLoading = false;
    }
  }

  get filteredCategories(): CategoryWithCount[] {
    const term = this.searchTerm.trim().toLowerCase();

    let result = this.categories.filter(({ category }) => {
      return (
        !term ||
        category.name.toLowerCase().includes(term) ||
        (category.description ?? '').toLowerCase().includes(term)
      );
    });

    result = [...result];

    switch (this.sortOption) {
      case 'name':
        result.sort((a, b) => a.category.name.localeCompare(b.category.name));
        break;

      case 'recent':
        result.sort(
          (a, b) =>
            new Date(b.category.updatedAt).getTime() -
            new Date(a.category.updatedAt).getTime(),
        );
        break;

      case 'questions':
        result.sort((a, b) => b.questionCount - a.questionCount);
        break;
    }

    return result;
  }

  get totalQuestions(): number {
    return this.categories.reduce(
      (total, item) => total + item.questionCount,
      0,
    );
  }

  openCategory(category: Category): void {
    this.router.navigate(['/categories', category.id, 'questions']);
  }

  openCreateDialog(): void {
    this.newCategoryName = '';
    this.newCategoryDescription = '';
    this.createError = '';
    this.showCreateDialog = true;
    this.activeMenuCategoryId = null;
  }

  closeCreateDialog(): void {
    if (this.isCreating) return;

    this.showCreateDialog = false;
    this.createError = '';
  }

  async createCategory(): Promise<void> {
    const name = this.newCategoryName.trim();

    if (!name) {
      this.createError = 'Please enter a collection name.';
      return;
    }

    this.isCreating = true;
    this.createError = '';

    try {
      await this.categoryService.create(name, this.newCategoryDescription);

      await this.loadLibrary();

      this.showCreateDialog = false;
      this.newCategoryName = '';
      this.newCategoryDescription = '';
    } catch (error) {
      console.error('Unable to create collection:', error);
      this.createError = 'Unable to create the collection.';
    } finally {
      this.isCreating = false;
    }
  }

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) return;

    this.importError = '';
    this.isImporting = true;

    try {
      const content = await file.text();

      const importData = this.questionImportService.validateImportFile(content);

      let categoryName = importData.categoryName.trim();

      if (!categoryName) {
        this.importError = 'The imported file has no collection name.';
        return;
      }

      // Check for duplicate collection names.
      const existingCategories = await this.categoryService.getAll();

      const duplicate = existingCategories.some(
        (category) =>
          category.name.trim().toLowerCase() === categoryName.toLowerCase(),
      );

      if (duplicate) {
        const newName = window.prompt(
          `"${categoryName}" already exists. Enter a new collection name:`,
          `${categoryName} (Imported)`,
        );

        if (newName === null) return;

        categoryName = newName.trim();

        if (!categoryName) {
          this.importError = 'Please enter a valid collection name.';
          return;
        }

        const nameExists = existingCategories.some(
          (category) =>
            category.name.trim().toLowerCase() === categoryName.toLowerCase(),
        );

        if (nameExists) {
          this.importError = 'A collection with that name already exists.';
          return;
        }
      }

      // Create the collection.
      const categoryId = await this.categoryService.create(
        categoryName,
        importData.categoryDescription,
      );

      // Import the questions.
      const importedCount = await this.questionService.createMany(
        categoryId,
        importData.questions,
      );

      await this.loadLibrary();

      window.alert(
        `Successfully imported ${importedCount} questions into "${categoryName}".`,
      );
    } catch (error) {
      console.error('Unable to import collection:', error);
      this.importError =
        error instanceof Error ? error.message : 'Unable to import the file.';
    } finally {
      this.isImporting = false;
      input.value = '';
    }
  }

  toggleMenu(categoryId: number): void {
    this.activeMenuCategoryId =
      this.activeMenuCategoryId === categoryId ? null : categoryId;
  }

  renameCategory(item: CategoryWithCount): void {
    this.activeMenuCategoryId = null;

    this.renamingCategoryId = item.category.id!;
    this.renameCategoryName = item.category.name;
    this.renameCategoryDescription = item.category.description ?? '';
    this.renameError = '';
    this.showRenameDialog = true;
  }

  closeRenameDialog(): void {
    if (this.isRenaming) return;

    this.showRenameDialog = false;
    this.renamingCategoryId = null;
    this.renameError = '';
  }

  async saveRename(): Promise<void> {
    const name = this.renameCategoryName.trim();

    if (!name) {
      this.renameError = 'Please enter a collection name.';
      return;
    }

    if (this.renamingCategoryId === null) return;

    this.isRenaming = true;
    this.renameError = '';

    try {
      await this.categoryService.update(
        this.renamingCategoryId,
        name,
        this.renameCategoryDescription,
      );

      await this.loadLibrary();

      this.showRenameDialog = false;
      this.renamingCategoryId = null;
    } catch (error) {
      console.error('Unable to rename collection:', error);
      this.renameError = 'Unable to rename the collection.';
    } finally {
      this.isRenaming = false;
    }
  }

  async deleteCategory(item: CategoryWithCount): Promise<void> {
    this.activeMenuCategoryId = null;

    const confirmed = window.confirm(
      `Delete "${item.category.name}" and all its questions? This cannot be undone.`,
    );

    if (!confirmed || !item.category.id) return;

    await this.categoryService.delete(item.category.id);
    await this.loadLibrary();
  }

  trackByCategory(index: number, item: CategoryWithCount): number {
    return item.category.id ?? index;
  }

  async exportCategory(item: CategoryWithCount): Promise<void> {
    this.activeMenuCategoryId = null;

    const categoryId = item.category.id;

    if (!categoryId) return;

    const questions = await this.questionService.getByCategory(categoryId);

    if (questions.length === 0) {
      window.alert('This collection has no questions to export.');
      return;
    }

    const exportData = {
      format: 'RecallMate',
      version: 1,
      categoryName: item.category.name ?? '',
      categoryDescription: item.category.description ?? '',
      questions: questions.map((question) => ({
        question: question.question,
        answer: question.answer,
        acceptedAnswers: question.acceptedAnswers ?? [],
      })),
    };

    const json = JSON.stringify(exportData, null, 2);

    const blob = new Blob([json], {
      type: 'application/json',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `${item.category.name
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '-')}-questions.json`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  openMergePractice(): void {
    this.selectedMergeCategoryIds = [];
    this.showMergeDialog = true;
    this.activeMenuCategoryId = null;
  }

  closeMergeDialog(): void {
    this.showMergeDialog = false;
    this.selectedMergeCategoryIds = [];
  }

  toggleMergeCategory(categoryId: number): void {
    if (this.selectedMergeCategoryIds.includes(categoryId)) {
      this.selectedMergeCategoryIds = this.selectedMergeCategoryIds.filter(
        (id) => id !== categoryId,
      );
    } else {
      this.selectedMergeCategoryIds = [
        ...this.selectedMergeCategoryIds,
        categoryId,
      ];
    }
  }

  get selectedMergeQuestionCount(): number {
    return this.categories
      .filter(({ category }) =>
        this.selectedMergeCategoryIds.includes(category.id!),
      )
      .reduce((total, item) => total + item.questionCount, 0);
  }

  async startMergedPractice(): Promise<void> {
    if (this.selectedMergeCategoryIds.length < 2) {
      return;
    }

    const categoryIds = this.selectedMergeCategoryIds.join(',');

    this.showMergeDialog = false;

    const success = await this.router.navigate(
      ['/categories', 'merged', 'practice'],
      {
        queryParams: { categoryIds },
      },
    );

    console.log('Navigation success:', success);
    console.log('Current URL:', this.router.url);
  }

  toggleSelectAllMergeCategories(): void {
    if (this.selectedMergeCategoryIds.length === this.categories.length) {
      this.selectedMergeCategoryIds = [];
    } else {
      this.selectedMergeCategoryIds = this.categories.map(
        (item) => item.category.id!,
      );
    }
  }
}
