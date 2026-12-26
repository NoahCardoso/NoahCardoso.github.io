// Browser port of SpecGen's templates and validator, so the demo can run on a
// static page. The original is Java + FreeMarker: github.com/NoahCardoso/SpecGen
// Left out here: relations between entities.

const SpecGen = (() => {
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const uncap = s => s[0].toLowerCase() + s.slice(1);

  const JAVA_TYPES = {
    string: 'String', int: 'int', integer: 'int', long: 'long',
    boolean: 'boolean', bool: 'boolean', char: 'char', character: 'char',
    double: 'double', float: 'float', uuid: 'UUID',
  };
  const BOXED = { int: 'Integer', char: 'Character', boolean: 'Boolean', long: 'Long' };

  const ENTITY_KEYS = ['name', 'table', 'package', 'fields', 'create', 'read', 'update', 'delete'];
  const FIELD_KEYS = ['type', 'primary', 'unique', 'nullable', 'ref', 'joinColumn', 'relationType'];

  class SpecError extends Error {}
  const fail = msg => { throw new SpecError(msg); };
  const isMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);

  const SCHEMA = jsyaml.FAILSAFE_SCHEMA.extend({ implicit: [jsyaml.types.null, jsyaml.types.merge] });
  const BOOL = { true: true, yes: true, on: true, false: false, no: false, off: false };
  function bool(f, key, fallback) {
    if (!isMap(f) || f[key] === undefined) return fallback;
    const v = String(f[key]).toLowerCase();
    return Object.hasOwn(BOOL, v) ? BOOL[v] : fail(`'${key}' must be true or false`);
  }

  function javaType(type) {
    const t = type.trim().toLowerCase();
    if (t === 'relation') fail('Relations between entities are left out of this browser copy.');
    return Object.hasOwn(JAVA_TYPES, t) ? JAVA_TYPES[t] : fail(`Unsupported field type: '${type.trim()}'`);
  }

  // Same checks, order and messages as SpecValidator.java. Unknown settings are
  // caught earlier in the original, by the YAML parser.
  function read(text) {
    let doc;
    try { doc = jsyaml.load(text, { schema: SCHEMA }); }
    catch (e) { fail(`This isn't valid YAML yet: ${e.reason || e.message}` + (e.mark ? ` (line ${e.mark.line + 1})` : '')); }
    if (!isMap(doc) || !Array.isArray(doc.entities) || !doc.entities.length)
      fail("Start the spec with 'entities:' and list at least one entity under it.");

    for (const k of Object.keys(doc))
      if (k !== 'entities') fail(`Unable to find property '${k}' on class: com.example.specgen.model.EntityWrapper`);
    return doc.entities.map(raw => {
      if (!isMap(raw)) fail('Each entity needs a name, a table and some fields.');
      for (const k of Object.keys(raw))
        if (!ENTITY_KEYS.includes(k)) fail(`Unable to find property '${k}' on class: com.example.specgen.model.Entity`);
      if (!isMap(raw.fields)) fail('Each entity needs at least one field.');
      for (const f of Object.values(raw.fields))
        for (const k of Object.keys(isMap(f) ? f : {}))
          if (!FIELD_KEYS.includes(k)) fail(`Unable to find property '${k}' on class: com.example.specgen.model.Field`);

      for (const [k, v] of [['name', raw.name], ['table', raw.table], ['package', raw.package],
        ...Object.entries(raw.fields).map(([key, f]) => [key, isMap(f) ? f.type : null])])
        if (v !== null && typeof v === 'object') fail(`'${k}' should be a single value`);

      if (raw.name == null) fail('Entity name must have a value');
      const name = String(raw.name), table = raw.table == null ? null : String(raw.table);
      if (!/^[A-Z][a-zA-Z0-9]*[a-z][a-zA-Z0-9]*$/.test(name)) fail(`Invalid entity name: '${name}'`);
      if (table === null) fail('Table must have a value');
      if (!/^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/.test(table)) fail(`Invalid table name: '${table}'`);

      const fields = Object.entries(raw.fields).map(([key, f]) => {
        if (!/^[A-Za-z]+[A-Za-z0-9]*$/.test(key)) fail(`Invalid field name: '${key}'`);
        const type = isMap(f) && f.type != null ? String(f.type) : '';
        if (!/^[A-Za-z]+$/.test(type)) fail(`Field type required for field: '${key}'`);
        return { name: key, type: javaType(type), primary: bool(f, 'primary', false),
                 unique: bool(f, 'unique', false), nullable: bool(f, 'nullable', true) };
      });
      const keys = fields.filter(f => f.primary);
      if (keys.length !== 1) fail(`Entity must have exactly one primary key, found: ${keys.length}`);
      const pk = keys[0];
      return { name, table, pkg: String(raw.package ?? 'com.example.demo'), fields, pk,
               boxed: BOXED[pk.type] || fail(`No boxed type for: '${pk.type}'`) };
    });
  }

  const getters = (fields, gap) => fields.map(f =>
`    public ${f.type} get${cap(f.name)}() {
        return ${f.name};
    }${gap}
    public void set${cap(f.name)}(${f.type} ${f.name}) {
        this.${f.name} = ${f.name};
    }`).join(gap + '\n');

  function entity(e) {
    const body = e.fields.map(f => {
      const out = [];
      if (f.primary) out.push('@Id', '@GeneratedValue');
      if (!f.nullable) out.push(f.type === 'String' ? '@NotBlank' : '@NotNull');
      if (f.unique || !f.nullable) {
        out.push('@Column(');
        if (!f.nullable) out.push('    nullable = false' + (f.unique ? ',' : ''));
        if (f.unique) out.push('    unique = true');
        out.push(')');
      }
      out.push(`private ${f.type} ${f.name};`);
      return out.map(l => '    ' + l).join('\n');
    }).join('\n\n');
    return `package ${e.pkg};

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;

@Entity
@Table(name = "${e.table}")
public class ${e.name} {

${body}

${getters(e.fields, '')}
}`;
  }

  const repository = e => `package ${e.pkg};

import org.springframework.data.jpa.repository.JpaRepository;

public interface ${e.name}Repository extends JpaRepository<${e.name}, ${e.boxed}> {
}`;

  const service = e => { const v = uncap(e.name), { name: id, type: T } = e.pk; return `package ${e.pkg};
import org.springframework.stereotype.Service;
import jakarta.persistence.EntityNotFoundException;
import java.util.List;

@Service
public class ${e.name}Service {

    private final ${e.name}Repository repo;

    public ${e.name}Service(
            ${e.name}Repository repo) {
        this.repo = repo;
    }

    public ${e.name} create(
            ${e.name} ${v}) {
        return repo.save(${v});
    }

    public List<${e.name}> findAll() {
        return repo.findAll();
    }

    public ${e.name} findById(${T} ${id}) {
        return repo.findById(${id})
            .orElseThrow(() -> new EntityNotFoundException("${e.name} not found with id: " + ${id}));
    }

    public ${e.name} update(
            ${T} ${id},
            ${e.name} updated) {
        ${e.name} existing = findById(${id});
${e.fields.filter(f => !f.primary).map(f => `        existing.set${cap(f.name)}(updated.get${cap(f.name)}());\n`).join('')}        return repo.save(existing);
    }

    public void delete(${T} ${id}) {
        findById(${id});
        repo.deleteById(${id});
    }
}`; };

  const controller = e => { const v = uncap(e.name), { name: id, type: T } = e.pk; return `package ${e.pkg};
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import jakarta.validation.Valid;
import java.util.List;
@RestController
@RequestMapping("/${e.table}")
public class ${e.name}Controller {
    private final ${e.name}Service service;
    public ${e.name}Controller(${e.name}Service service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<${e.name}> create(
            @Valid @RequestBody ${e.name} ${v}) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(${v}));
    }

    @GetMapping
    public List<${e.name}> getAll() {
        return service.findAll();
    }

    @GetMapping("/{${id}}")
    public ResponseEntity<${e.name}> getOne(@PathVariable ${T} ${id}) {
        return ResponseEntity.ok(service.findById(${id}));
    }

    @PutMapping("/{${id}}")
    public ResponseEntity<${e.name}> update(
            @PathVariable ${T} ${id},
            @Valid @RequestBody ${e.name} updated) {
        return ResponseEntity.ok(service.update(${id}, updated));
    }

    @DeleteMapping("/{${id}}")
    public ResponseEntity<Void> delete(@PathVariable ${T} ${id}) {
        service.delete(${id});
        return ResponseEntity.noContent().build();
    }
}`; };

  const requestDto = e => { const v = uncap(e.name), rest = e.fields.filter(f => !f.primary); return `package ${e.pkg};

public class ${e.name}RequestDto {

${rest.map(f => `    private ${f.type} ${f.name};`).join('\n')}

    public ${e.name} toEntity() {
        ${e.name} ${v} = new ${e.name}();
${rest.map(f => `        ${v}.set${cap(f.name)}(this.${f.name});\n`).join('')}        return ${v};
    }

${getters(rest, '\n')}
}`; };

  const responseDto = e => { const v = uncap(e.name); return `package ${e.pkg};

public class ${e.name}ResponseDto {

${e.fields.map(f => `    private ${f.type} ${f.name};`).join('\n')}

    public static ${e.name}ResponseDto fromEntity(${e.name} ${v}) {
        ${e.name}ResponseDto dto = new ${e.name}ResponseDto();
${e.fields.map(f => `        dto.set${cap(f.name)}(${v}.get${cap(f.name)}());\n`).join('')}        return dto;
    }

${getters(e.fields, '\n')}
}`; };

  // Returns [{ name, text }] or throws a SpecError with the message to show.
  function generate(text) {
    return read(text).flatMap(e => [
      { name: `${e.name}.java`, text: entity(e) },
      { name: `${e.name}Controller.java`, text: controller(e) },
      { name: `${e.name}Service.java`, text: service(e) },
      { name: `${e.name}Repository.java`, text: repository(e) },
      { name: `${e.name}RequestDto.java`, text: requestDto(e) },
      { name: `${e.name}ResponseDto.java`, text: responseDto(e) },
    ]);
  }

  return { generate, SpecError };
})();
