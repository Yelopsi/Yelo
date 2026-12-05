'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('Psychologists').catch(() => ({}));
    if (!tableDesc.show_public_availability) {
      await queryInterface.addColumn('Psychologists', 'show_public_availability', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('Psychologists').catch(() => ({}));
    if (tableDesc.show_public_availability) {
      await queryInterface.removeColumn('Psychologists', 'show_public_availability');
    }
  },
};
