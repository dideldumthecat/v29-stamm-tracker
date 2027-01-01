<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Text attributes are single-line or multiline. All existing ones stay multiline, as the app showed them, except the sponsor name. */
final class Version20270101130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add attributes.is_multiline';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attributes ADD is_multiline TINYINT DEFAULT 0 NOT NULL');
        $this->addSql('UPDATE attributes SET is_multiline = 1 WHERE type = \'text\' AND (`key` IS NULL OR `key` != \'sponsor_name\')');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attributes DROP is_multiline');
    }
}
