'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class TalentPoolEntry extends Model {
    static associate(models) {
      // Sem associações obrigatórias
    }
  }

  TalentPoolEntry.init({
    nome: {
      type: DataTypes.STRING(180),
      allowNull: false
    },
    email: {
      type: DataTypes.STRING(180),
      allowNull: false,
      validate: {
        isEmail: true
      }
    },
    telefone: {
      type: DataTypes.STRING(60),
      allowNull: true
    },
    area: {
      type: DataTypes.STRING(120),
      allowNull: false
    },
    perfilUrl: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    resumo: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    consent: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    source: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'web'
    },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'novo'
    },
    adminNotes: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    resumeFileName: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    resumeMimeType: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    resumeSize: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    resumeData: {
      type: DataTypes.BLOB,
      allowNull: true
    }
  }, {
    sequelize,
    modelName: 'TalentPoolEntry',
    tableName: 'TalentPoolEntries',
    timestamps: true
  });

  return TalentPoolEntry;
};
