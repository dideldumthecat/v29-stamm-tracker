<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** One row per installation of the app: who, since when, what is still waiting on it (dashboard "Länger nicht synchronisiert"). */
final class Version20261206130515 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the table of devices (installations of the app)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE devices (install_id BINARY(16) NOT NULL, label VARCHAR(80) DEFAULT NULL, first_seen_at DATETIME NOT NULL, last_seen_at DATETIME NOT NULL, last_synced_at DATETIME DEFAULT NULL, pending_entries INT UNSIGNED NOT NULL, pending_photos INT UNSIGNED NOT NULL, oldest_pending_at DATETIME DEFAULT NULL, user_id BINARY(16) NOT NULL, INDEX idx_devices_oldest_pending (oldest_pending_at), INDEX IDX_11074E9AA76ED395 (user_id), PRIMARY KEY (install_id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('ALTER TABLE devices ADD CONSTRAINT FK_11074E9AA76ED395 FOREIGN KEY (user_id) REFERENCES users (id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE devices DROP FOREIGN KEY FK_11074E9AA76ED395');
        $this->addSql('DROP TABLE devices');
    }
}
