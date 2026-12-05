'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('Psychologists').catch(() => ({}));
    if (!tableDesc.video_url) {
      await queryInterface.addColumn('Psychologists', 'video_url', {
        type: Sequelize.STRING(500),
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!tableDesc.video_poster_url) {
      await queryInterface.addColumn('Psychologists', 'video_poster_url', {
        type: Sequelize.STRING(500),
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!tableDesc.video_duration) {
      await queryInterface.addColumn('Psychologists', 'video_duration', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!tableDesc.video_public_id) {
      await queryInterface.addColumn('Psychologists', 'video_public_id', {
        type: Sequelize.STRING(255),
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!tableDesc.video_title) {
      await queryInterface.addColumn('Psychologists', 'video_title', {
        type: Sequelize.STRING(140),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('Psychologists').catch(() => ({}));
    if (tableDesc.video_title) await queryInterface.removeColumn('Psychologists', 'video_title');
    if (tableDesc.video_public_id) await queryInterface.removeColumn('Psychologists', 'video_public_id');
    if (tableDesc.video_duration) await queryInterface.removeColumn('Psychologists', 'video_duration');
    if (tableDesc.video_poster_url) await queryInterface.removeColumn('Psychologists', 'video_poster_url');
    if (tableDesc.video_url) await queryInterface.removeColumn('Psychologists', 'video_url');
  }
};
