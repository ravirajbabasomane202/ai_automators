/**
 * Safety Rules Engine
 * Central configuration for dangerous operations
 */

const SafetyRules = {
  delete_project: {
    level: 'high',
    message: 'This will permanently delete the project and all associated files.',
    requireText: 'DELETE'
  },

  delete_memory: {
    level: 'medium',
    message: 'This memory entry will be permanently removed.'
  },

  delete_goal: {
    level: 'medium',
    message: 'This goal will be permanently deleted.'
  },

  delete_workflow: {
    level: 'medium',
    message: 'This workflow will be permanently deleted.'
  },

  run_destructive_command: {
    level: 'high',
    message: 'This command may delete or overwrite system files.',
    requireText: 'CONFIRM'
  },

  reset_settings: {
    level: 'medium',
    message: 'All preferences will be reset to their default values.',
    requireText: 'RESET'
  },

  reset_memory: {
    level: 'high',
    message: 'This will clear ALL stored memory entries. This cannot be undone.',
    requireText: 'CLEAR ALL'
  }
};
