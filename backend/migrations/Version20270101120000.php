<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use App\Entity\AttributeType;
use App\Migration\AttributeMigration;
use Doctrine\DBAL\Schema\Schema;

/** Stem sponsorships ("Stammpatenschaft"): whether a stem has one and, with consent, the sponsor's name. */
final class Version20270101120000 extends AttributeMigration
{
    public function getDescription(): string
    {
        return 'Add the system attributes "sponsorship" and "sponsor_name"';
    }

    public function up(Schema $schema): void
    {
        $this->addAttribute(key: 'sponsorship', name: 'Stammpatenschaft', type: AttributeType::Boolean, appliesTo: ['stem'], inheritable: false);
        $this->addAttribute(key: 'sponsor_name', name: 'Patenname', type: AttributeType::Text, appliesTo: ['stem'], inheritable: false, description: 'Leer = anonym. Name nur mit Einverständnis.');
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException();
    }
}
